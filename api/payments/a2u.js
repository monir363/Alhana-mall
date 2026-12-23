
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

    // 1. Verify user with Pi
    const userResponse = await fetch(
      "https://api.minepi.com/v2/me",
      {
        method: "GET",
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

    // 3. Check incomplete A2U payments
    const incomplete = await pi.getIncompleteServerPayments();

    if (incomplete && incomplete.length > 0) {
      const pending = incomplete[0];

      if (
        pending.user_uid !== uid ||
        pending.metadata?.purpose !== "testnet_a2u"
      ) {
        return res.status(409).json({
          success: false,
          error: "Another incomplete payment exists. Manual verification is required."
        });
      }

      const paymentId = pending.identifier;

      if (!paymentId) {
        return res.status(500).json({
          success: false,
          error: "Incomplete payment has no identifier"
        });
      }

      let txid = pending.transaction?.txid;

      if (!txid) {
        txid = await pi.submitPayment(paymentId);
      }

      if (!txid) {
        return res.status(500).json({
          success: false,
          error: "Could not obtain transaction ID"
        });
      }

      const completedPayment = await pi.completePayment(
        paymentId,
        txid
      );

      return res.status(200).json({
        success: true,
        recovered: true,
        paymentId,
        txid,
        payment: completedPayment
      });
    }

    // 4. Create a new A2U payment
    const paymentId = await pi.createPayment({
      amount: 0.1,
      memo: "Alhana Mall Testnet Reward",
      metadata: {
        purpose: "testnet_a2u"
      },
      uid: uid
    });

    if (!paymentId) {
      throw new Error("Pi did not return a payment ID");
    }

    // 5. Submit payment
    const txid = await pi.submitPayment(paymentId);

    if (!txid) {
      throw new Error("Pi did not return a transaction ID");
    }

    // 6. Complete payment
    const completedPayment = await pi.completePayment(
      paymentId,
      txid
    );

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
