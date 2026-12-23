
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed"
    });
  }

  try {
    const { paymentId, txid } = req.body || {};
    const apiKey = process.env.PI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        success: false,
        error: "PI_API_KEY is missing in Vercel"
      });
    }

    if (
      typeof paymentId !== "string" ||
      !paymentId.trim() ||
      typeof txid !== "string" ||
      !txid.trim()
    ) {
      return res.status(400).json({
        success: false,
        error: "paymentId and txid are required"
      });
    }

    const paymentUrl =
      `https://api.minepi.com/v2/payments/${encodeURIComponent(paymentId)}`;

    const headers = {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json"
    };

    // 1. Get payment details from Pi
    const checkResponse = await fetch(paymentUrl, {
      method: "GET",
      headers
    });

    const checkData = await checkResponse.json().catch(() => ({}));

    if (!checkResponse.ok) {
      return res.status(checkResponse.status).json({
        success: false,
        error: "Could not verify payment with Pi",
        details: checkData
      });
    }

    // 2. Verify payment identity
    if (checkData.identifier !== paymentId) {
      return res.status(400).json({
        success: false,
        error: "Payment ID mismatch"
      });
    }

    // 3. Reject cancelled payments
    if (
      checkData.status?.cancelled === true ||
      checkData.status?.user_cancelled === true
    ) {
      return res.status(400).json({
        success: false,
        error: "This payment was cancelled"
      });
    }

    // 4. Verify transaction ID
    const verifiedTxid = checkData.transaction?.txid;

    if (!verifiedTxid || verifiedTxid !== txid) {
      return res.status(400).json({
        success: false,
        error: "Transaction ID does not match"
      });
    }

    // 5. Verify blockchain transaction
    if (
      checkData.status?.transaction_verified !== true ||
      checkData.transaction?.verified !== true
    ) {
      return res.status(400).json({
        success: false,
        error: "Pi transaction is not verified yet"
      });
    }

    // 6. Do not complete twice
    if (checkData.status?.developer_completed === true) {
      return res.status(200).json({
        success: true,
        alreadyCompleted: true,
        payment: checkData
      });
    }

    // 7. Complete payment with Pi
    const completeResponse = await fetch(
      `${paymentUrl}/complete`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ txid })
      }
    );

    const completeData = await completeResponse.json().catch(() => ({}));

    if (!completeResponse.ok) {
      return res.status(completeResponse.status).json({
        success: false,
        error: "Pi payment completion failed",
        details: completeData
      });
    }

    return res.status(200).json({
      success: true,
      payment: completeData
    });

  } catch (err) {
    console.error("Pi completion error:", err.message);

    return res.status(500).json({
      success: false,
      error: "Internal payment completion error"
    });
  }
}
