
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

    // Verify the authenticated user with Pi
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

    const PiClient = PiNetwork.default || PiNetwork;
    const pi = new PiClient(apiKey, walletSeed);

    // Check for an existing incomplete A2U payment
    const incomplete = await pi.getIncompleteServerPayments();

    if (incomplete && incomplete.length > 0) {
      return res.status(409).json({
        success: false,
        error: "An incomplete A2U payment already exists. It must be recovered before creating another.",
        payment: incomplete[0]
      });
    }

    // 1. Create payment
    const paymentId = await pi.createPayment({
      amount: 0.1,
      memo: "Alhana Mall Testnet Reward",
      metadata: {
        purpose: "testnet_a2u"
      },
      uid: uid
    });

    // 2. Submit payment to Pi Blockchain
    const txid = await pi.submitPayment(paymentId);

    // 3. Complete payment on Pi servers
    const completedPayment = await pi.completePayment(
      paymentId,
      txid
    );

    return res.status(200).json({
      success: true,
      paymentId,
      txid,
      payment: completedPayment
    });

  } catch (error) {
    console.error("A2U Error:", {
      message: error.message,
      code: error.code
    });

    return res.status(500).json({
      success: false,
      error: error.message || "A2U payment failed",
      code: error.code || null
    });
  }
}
