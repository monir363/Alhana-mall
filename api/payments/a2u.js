
import PiNetwork from "pi-backend";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false });
  }

  try {
    const { uid, accessToken } = req.body || {};
    const apiKey = process.env.PI_API_KEY;
    const walletSeed = process.env.PI_WALLET_SEED;

    if (!apiKey || !walletSeed || !uid || !accessToken) {
      return res.status(400).json({
        success: false,
        error: "Missing required configuration"
      });
    }

    const userResponse = await fetch(
      "https://api.minepi.com/v2/me",
      {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    const user = await userResponse.json();

    if (!userResponse.ok || user.uid !== uid) {
      return res.status(401).json({
        success: false,
        error: "User verification failed"
      });
    }

    const PiClient = PiNetwork.default || PiNetwork;
    const pi = new PiClient(apiKey, walletSeed);

    const payments = await pi.getIncompleteServerPayments();

    if (!Array.isArray(payments)) {
      throw new Error("Unexpected response from Pi SDK");
    }

    const result = payments.map(p => ({
      identifier: p.identifier,
      amount: p.amount,
      direction: p.direction,
      network: p.network,
      purpose: p.metadata?.purpose,
      sameUser: p.user_uid === uid,
      hasTransaction: !!p.transaction?.txid,
      status: p.status
    }));

    console.log("A2U READ ONLY CHECK:", JSON.stringify(result));

    return res.status(200).json({
      success: true,
      count: payments.length,
      payments: result
    });

  } catch (error) {
    console.error("A2U CHECK ERROR:", error.message);

    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}
