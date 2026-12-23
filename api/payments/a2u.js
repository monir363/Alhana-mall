
import PiNetwork from "pi-backend";

const PAYMENT_ID = "AXL40pKn0v4wQOporXqpz6YBate8";

const EXPECTED_ADDRESS =
  "GDFDWQT7UCRHIXB4TTNMZZLA4V3DB5GCHQJVBLSPDZQIZG52BZTRIY6V";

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
    const walletSeed = process.env.PI_WALLET_PRIVATE_SEED;

    // Identify exactly which required value is missing.
    const missing = [];

    if (!apiKey) missing.push("PI_API_KEY");
    if (!walletSeed) missing.push("PI_WALLET_PRIVATE_SEED");
    if (!uid) missing.push("uid");
    if (!accessToken) missing.push("accessToken");

    if (missing.length > 0) {
      console.error("A2U MISSING:", missing);

      return res.status(500).json({
        success: false,
        error: "Missing required fields",
        missing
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

    // 2. Initialize Pi Backend SDK.
    const pi = new PiNetwork(apiKey, walletSeed);

    // 3. Retrieve the existing payment.
    const payment = await pi.getPayment(PAYMENT_ID);

    if (!payment || payment.identifier !== PAYMENT_ID) {
      return res.status(404).json({
        success: false,
        error: "Existing payment not found"
      });
    }

    // 4. Verify payment details.
    if (
      payment.amount !== 0.1 ||
      payment.direction !== "app_to_user" ||
      payment.network !== "Pi Testnet" ||
      payment.to_address !== EXPECTED_ADDRESS ||
      payment.user_uid !== uid ||
      payment.metadata?.purpose !== "testnet_a2u"
    ) {
      return res.status(403).json({
        success: false,
        error: "Payment details do not match"
      });
    }

    const status = payment.status || {};

    if (status.cancelled || status.user_cancelled) {
      return res.status(409).json({
        success: false,
        error: "Payment has been cancelled"
      });
    }

    if (!status.developer_approved) {
      return res.status(409).json({
        success: false,
        error: "Payment is not approved"
      });
    }

    if (status.developer_completed) {
      return res.status(200).json({
        success: true,
        message: "Payment was already completed",
        paymentId: PAYMENT_ID
      });
    }

    // 5. Reuse existing transaction if available.
    let txid = payment.transaction?.txid;

    if (!txid) {
      txid = await pi.submitPayment(PAYMENT_ID);
    }

    if (!txid) {
      throw new Error("Pi did not return a transaction ID");
    }

    console.log("A2U TRANSACTION SUBMITTED:", PAYMENT_ID);

    // 6. Complete the same payment.
    const completed = await pi.completePayment(
      PAYMENT_ID,
      txid
    );

    console.log(
      "A2U COMPLETION STATUS:",
      JSON.stringify(completed.status)
    );

    if (!completed.status?.developer_completed) {
      return res.status(502).json({
        success: false,
        error: "Transaction submitted but payment is not completed",
        paymentId: PAYMENT_ID,
        txid
      });
    }

    return res.status(200).json({
      success: true,
      message: "Payment completed successfully",
      paymentId: PAYMENT_ID,
      txid,
      amount: completed.amount,
      status: completed.status
    });

  } catch (error) {
    console.error("A2U RECOVERY ERROR:", error);

    return res.status(500).json({
      success: false,
      error: "Payment recovery failed",
      details: error.message
    });
  }
}
