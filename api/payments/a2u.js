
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
        error: "Missing user authentication"
      });
    }

    // Verify Pi user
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

    // Initialize Pi SDK
    const PiClient = PiNetwork.default || PiNetwork;
    const pi = new PiClient(apiKey, walletSeed);

    // Retrieve incomplete A2U payments using official SDK
    const incomplete = await pi.getIncompleteServerPayments();

    if (!Array.isArray(incomplete)) {
      throw new Error(
        "Pi returned an unexpected incomplete payments response"
      );
    }

    const paymentId = "AXL40pKn0v4wQOporXqpz6YBate8";

    const pending = incomplete.find(
      payment => payment.identifier === paymentId
    );

    // Never create another payment while recovery is unconfirmed
    if (!pending) {
      console.error(
        "A2U RECOVERY: Existing payment not found in incomplete list",
        JSON.stringify(incomplete)
      );

      return res.status(409).json({
        success: false,
        error: "Existing payment was not found. No new payment was created."
      });
    }

    // Verify payment details
    if (
      pending.user_uid !== uid ||
      pending.direction !== "app_to_user" ||
      Number(pending.amount) !== 0.1 ||
      pending.network !== "Pi Testnet" ||
      pending.metadata?.purpose !== "testnet_a2u"
    ) {
      return res.status(409).json({
        success: false,
        error: "Payment details do not match. Recovery stopped."
      });
    }

    if (
      pending.status?.cancelled ||
      pending.status?.user_cancelled
    ) {
      return res.status(409).json({
        success: false,
        error: "Payment was cancelled."
      });
    }

    if (pending.status?.developer_completed) {
      return res.status(200).json({
        success: true,
        alreadyCompleted: true,
        payment: pending
      });
    }

    if (!pending.status?.developer_approved) {
      return res.status(409).json({
        success: false,
        error: "Payment is not developer approved."
      });
    }

    // Submit the existing payment if it has no transaction
    let txid = pending.transaction?.txid;

    if (!txid) {
      txid = await pi.submitPayment(paymentId);
    }

    if (!txid || typeof txid !== "string") {
      throw new Error("Invalid transaction ID returned by Pi");
    }

    // Complete the same existing payment
    const completed = await pi.completePayment(
      paymentId,
      txid
    );

    if (!completed?.status?.developer_completed) {
      return res.status(409).json({
        success: false,
        error: "Pi has not confirmed payment completion.",
        payment: completed
      });
    }

    return res.status(200).json({
      success: true,
      recovered: true,
      paymentId,
      txid,
      payment: completed
    });

  } catch (error) {
    console.error("A2U RECOVERY ERROR:", JSON.stringify({
      message: error.message,
      status: error.response?.status || null,
      response: error.response?.data || null
    }));

    return res.status(500).json({
      success: false,
      error: "A2U recovery failed. Check Vercel logs."
    });
  }
}
