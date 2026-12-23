
import PiNetwork from "pi-backend";

const AMOUNT = 0.1;
const PURPOSE = "alhana_testnet_claim";

async function redis(command) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;

  if (!url || !token) {
    throw new Error("Upstash configuration is missing");
  }

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(command)
  });

  const data = await response.json();

  if (!response.ok || data.error) {
    throw new Error(data.error || "Redis request failed");
  }

  return data.result;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed"
    });
  }

  let lockKey = null;
  let lockToken = null;

  try {
    const { uid, accessToken } = req.body || {};

    const apiKey = process.env.PI_API_KEY;
    const walletSeed = process.env.PI_WALLET_SEED;

    if (!apiKey || !walletSeed || !uid || !accessToken) {
      return res.status(400).json({
        success: false,
        error: "Missing required configuration or authentication"
      });
    }

    // 1. Verify Pi user.
    const userResponse = await fetch(
      "https://api.minepi.com/v2/me",
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    const userData = await userResponse.json();

    if (!userResponse.ok || userData.uid !== uid) {
      return res.status(401).json({
        success: false,
        error: "Pi user verification failed"
      });
    }

    // 2. Initialize Pi SDK.
    const pi = new PiNetwork(apiKey, walletSeed);

    const claimKey = `alhana:claim:${uid}`;
    lockKey = `alhana:lock:${uid}`;
    lockToken = crypto.randomUUID();

    // 3. Acquire atomic lock.
    const lockResult = await redis([
      "SET",
      lockKey,
      lockToken,
      "NX",
      "EX",
      120
    ]);

    if (lockResult !== "OK") {
      return res.status(409).json({
        success: false,
        error: "A claim is already being processed. Please wait."
      });
    }

    // 4. Check previous claim.
    const saved = await redis(["GET", claimKey]);

    let record = saved ? JSON.parse(saved) : null;

    if (record?.status === "PAID") {
      return res.status(200).json({
        success: false,
        alreadyClaimed: true,
        error: "You have already received your 0.1 Test-Pi reward."
      });
    }

    // 5. Recover an existing incomplete payment.
    if (!record) {
      const incompleteResponse =
        await pi.getIncompleteServerPayments();

      const incomplete = Array.isArray(incompleteResponse)
        ? incompleteResponse
        : Array.isArray(
            incompleteResponse?.incomplete_server_payments
          )
          ? incompleteResponse.incomplete_server_payments
          : [];

      const existing = incomplete.find(payment =>
        payment.user_uid === uid &&
        payment.metadata?.purpose === PURPOSE &&
        payment.metadata?.claimUid === uid
      );

      if (existing) {
        record = {
          uid,
          paymentId: existing.identifier,
          status: "PENDING"
        };

        await redis([
          "SET",
          claimKey,
          JSON.stringify(record)
        ]);

      } else if (
        incompleteResponse &&
        !Array.isArray(incompleteResponse) &&
        !Array.isArray(
          incompleteResponse.incomplete_server_payments
        )
      ) {
        throw new Error(
          "Unexpected response from Pi incomplete payments API"
        );
      }
    }

    // 6. Create a new A2U payment if none exists.
    if (!record) {
      const paymentId = await pi.createPayment({
        amount: AMOUNT,
        memo: "Alhana Mall Testnet Reward",
        metadata: {
          purpose: PURPOSE,
          claimUid: uid
        },
        uid
      });

      if (!paymentId) {
        throw new Error("Pi did not return a payment ID");
      }

      record = {
        uid,
        paymentId,
        status: "PENDING",
        createdAt: new Date().toISOString()
      };

      await redis([
        "SET",
        claimKey,
        JSON.stringify(record)
      ]);
    }

    // 7. Retrieve and verify payment.
    const payment = await pi.getPayment(record.paymentId);

    if (
      !payment ||
      payment.identifier !== record.paymentId ||
      payment.user_uid !== uid ||
      payment.amount !== AMOUNT ||
      payment.direction !== "app_to_user" ||
      payment.network !== "Pi Testnet" ||
      payment.metadata?.purpose !== PURPOSE ||
      payment.metadata?.claimUid !== uid
    ) {
      throw new Error("A2U payment verification failed");
    }

    // 8. Check completed payment.
    if (payment.status?.developer_completed) {
      record.status = "PAID";
      record.txid =
        payment.transaction?.txid || record.txid;

      await redis([
        "SET",
        claimKey,
        JSON.stringify(record)
      ]);

      return res.status(200).json({
        success: true,
        alreadyCompleted: true,
        txid: record.txid
      });
    }

    if (
      payment.status?.cancelled ||
      payment.status?.user_cancelled
    ) {
      return res.status(409).json({
        success: false,
        error: "This payment was cancelled. Contact support."
      });
    }

    // 9. Submit payment.
    let txid = payment.transaction?.txid || record.txid;

    if (!txid) {
      txid = await pi.submitPayment(record.paymentId);
    }

    if (!txid) {
      throw new Error("Pi did not return a transaction ID");
    }

    record.status = "SUBMITTED";
    record.txid = txid;

    await redis([
      "SET",
      claimKey,
      JSON.stringify(record)
    ]);

    // 10. Complete payment.
    const completed = await pi.completePayment(
      record.paymentId,
      txid
    );

    if (!completed.status?.developer_completed) {
      return res.status(502).json({
        success: false,
        error: "Payment submitted but completion is pending",
        txid
      });
    }

    // 11. Save successful claim.
    record.status = "PAID";
    record.txid = txid;
    record.completedAt = new Date().toISOString();

    await redis([
      "SET",
      claimKey,
      JSON.stringify(record)
    ]);

    console.log("ALHANA A2U SUCCESS:", uid, txid);

    return res.status(200).json({
      success: true,
      message: "0.1 Test-Pi sent successfully",
      amount: AMOUNT,
      paymentId: record.paymentId,
      txid
    });

  } catch (error) {
    console.error("ALHANA A2U ERROR:", error);

    return res.status(500).json({
      success: false,
      error: "A2U payment processing failed",
      details: error.message
    });

  } finally {
    if (lockKey && lockToken) {
      try {
        await redis([
          "EVAL",
          "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
          "1",
          lockKey,
          lockToken
        ]);
      } catch (error) {
        console.error("Lock release error:", error);
      }
    }
  }
}
