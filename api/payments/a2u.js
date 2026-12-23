
import PiNetwork from "pi-backend";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed"
    });
  }

  try {
    const { uid, accessToken } = req.body || {};

    const apiKey = process.env.PI_API_KEY;
    const walletSeed = process.env.PI_WALLET_SEED;

    if (!apiKey || !walletSeed) {
      return res.status(500).json({
        success: false,
        error: "Missing server environment variables"
      });
    }

    if (!uid || !accessToken) {
      return res.status(400).json({
        success: false,
        error: "User UID and access token are required"
      });
    }

    // 1. Verify authenticated Pi user
    const userResponse = await fetch(
      "https://api.minepi.com/v2/me",
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    const userData = await userResponse.json().catch(() => ({}));

    if (!userResponse.ok || userData.uid !== uid) {
      return res.status(401).json({
        success: false,
        error: "Pi user verification failed"
      });
    }

    // 2. Initialize Pi backend
    const PiClient = PiNetwork.default || PiNetwork;
    const pi = new PiClient(apiKey, walletSeed);

    const headers = {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json"
    };

    // 3. Get incomplete A2U payments directly from Pi
    const pendingResponse = await fetch(
      "https://api.minepi.com/v2/payments/incomplete_server_payments",
      {
        method: "GET",
        headers
      }
    );

    const pendingData = await pendingResponse.json().catch(() => ({}));

    if (!pendingResponse.ok) {
      throw new Error(
        "Could not retrieve incomplete Pi payments: " +
        JSON.stringify(pendingData)
      );
    }

    const incomplete = Array.isArray(pendingData)
      ? pendingData
      : pendingData.incomplete_server_payments || [];

    // 4. Recover existing payment before creating another
    if (incomplete.length > 0) {
      const pending = incomplete.find(
        payment =>
          payment.identifier === "AXL40pKn0v4wQOporXqpz6YBate8"
      );

      if (!pending) {
        return res.status(409).json({
          success: false,
          error: "Another incomplete payment exists. No new payment was created."
        });
      }

      if (
        pending.user_uid !== uid ||
        pending.metadata?.purpose !== "testnet_a2u" ||
        pending.direction !== "app_to_user" ||
        Number(pending.amount) !== 0.1 ||
        pending.network !== "Pi Testnet"
      ) {
        return res.status(409).json({
          success: false,
          error: "Pending payment details do not match. Manual verification required."
        });
      }

      if (
        pending.status?.cancelled ||
        pending.status?.user_cancelled
      ) {
        return res.status(409).json({
          success: false,
          error: "The pending payment was cancelled."
        });
      }

      if (pending.status?.developer_completed) {
        return res.status(200).json({
          success: true,
          recovered: true,
          alreadyCompleted: true,
          payment: pending
        });
      }

      if (!pending.status?.developer_approved) {
        return res.status(409).json({
          success: false,
          error: "Pending payment is not approved."
        });
      }

      const paymentId = pending.identifier;

      // Use existing TXID or submit the pending transaction
      let txid = pending.transaction?.txid;

      if (!txid) {
        txid = await pi.submitPayment(paymentId);
      }

      if (!txid || typeof txid !== "string") {
        throw new Error("Pi did not return a valid transaction ID");
      }

      // Complete the same existing payment
      const completedPayment = await pi.completePayment(
        paymentId,
        txid
      );

      if (!completedPayment?.status?.developer_completed) {
        return res.status(409).json({
          success: false,
          error: "Pi did not confirm payment completion.",
          payment: completedPayment
        });
      }

      return res.status(200).json({
        success: true,
        recovered: true,
        paymentId,
        txid,
        payment: completedPayment
      });
    }

    // 5. No incomplete payment: create a new A2U payment
    const paymentId = await pi.createPayment({
      amount: 0.1,
      memo: "Alhana Mall Testnet Reward",
      metadata: {
        purpose: "testnet_a2u"
      },
      uid
    });

    if (!paymentId) {
      throw new Error("Pi did not return a payment ID");
    }

    // 6. Submit payment
    const txid = await pi.submitPayment(paymentId);

    if (!txid) {
      throw new Error("Pi did not return a transaction ID");
    }

    // 7. Complete payment
    const completedPayment = await pi.completePayment(
      paymentId,
      txid
    );

    if (!completedPayment?.status?.developer_completed) {
      return res.status(409).json({
        success: false,
        error: "Pi did not confirm payment completion.",
        payment: completedPayment
      });
    }

    return res.status(200).json({
      success: true,
      recovered: false,
      paymentId,
      txid,
      payment: completedPayment
    });

  } catch (error) {
    const details = {
      message: error.message,
      code: error.code,
      status: error.response?.status || null,
      url: error.config?.url || null,
      response: error.response?.data || null
    };

    console.error(
      "A2U FULL ERROR:",
      JSON.stringify(details, null, 2)
    );

    return res.status(500).json({
      success: false,
      error: "A2U payment failed. Check Vercel logs."
    });
  }
}
