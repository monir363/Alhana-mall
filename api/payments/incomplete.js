
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  try {
    const { payment } = req.body || {};
    const apiKey = process.env.PI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "PI_API_KEY is missing in Vercel"
      });
    }

    if (!payment || typeof payment.identifier !== "string" || !payment.identifier.trim()) {
      return res.status(400).json({
        error: "Invalid payment data"
      });
    }

    const paymentId = payment.identifier.trim();

    const headers = {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json"
    };

    // Get the real payment details from Pi
    const checkResponse = await fetch(
      `https://api.minepi.com/v2/payments/${encodeURIComponent(paymentId)}`,
      {
        method: "GET",
        headers
      }
    );

    const checkData = await checkResponse.json().catch(() => ({}));

    if (!checkResponse.ok) {
      return res.status(checkResponse.status).json({
        error: "Could not verify payment with Pi",
        details: checkData
      });
    }

    if (checkData.identifier !== paymentId) {
      return res.status(400).json({
        error: "Payment ID mismatch"
      });
    }

    if (
      checkData.status?.cancelled ||
      checkData.status?.canceled ||
      checkData.status?.Pioneer_cancelled
    ) {
      return res.status(400).json({
        error: "Payment was cancelled"
      });
    }

    if (checkData.status?.developer_completed) {
      return res.status(200).json({
        success: true,
        alreadyCompleted: true,
        payment: checkData
      });
    }

    const txid = checkData.transaction?.txid;

    // Never cancel automatically if the transaction is missing
    if (!txid) {
      return res.status(409).json({
        error: "Transaction is not available yet. Payment was not cancelled."
      });
    }

    if (checkData.status?.transaction_verified !== true) {
      return res.status(409).json({
        error: "Pi has not verified this transaction yet. Payment was not completed."
      });
    }

    // Complete only with the transaction ID returned by Pi
    const completeResponse = await fetch(
      `https://api.minepi.com/v2/payments/${encodeURIComponent(paymentId)}/complete`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ txid })
      }
    );

    const completeData = await completeResponse.json().catch(() => ({}));

    return res.status(completeResponse.status).json({
      success: completeResponse.ok,
      payment: completeData
    });

  } catch (err) {
    console.error("Incomplete payment error:", err);

    return res.status(500).json({
      error: "Internal incomplete payment error"
    });
  }
}
