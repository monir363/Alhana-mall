

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { paymentId, txid } = req.body || {};
    const apiKey = process.env.PI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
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
        error: "paymentId and txid are required"
      });
    }

    const baseUrl = "https://api.minepi.com/v2";
    const paymentUrl =
      `${baseUrl}/payments/${encodeURIComponent(paymentId)}`;

    const headers = {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json"
    };

    // 1. Verify the payment with Pi servers
    const checkResponse = await fetch(paymentUrl, {
      method: "GET",
      headers
    });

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
      checkData.status?.canceled ||
      checkData.status?.Pioneer_cancelled
    ) {
      return res.status(400).json({
        error: "This payment was cancelled"
      });
    }

    // Already completed: do not complete it again
    if (checkData.status?.developer_completed) {
      return res.status(200).json({
        success: true,
        alreadyCompleted: true,
        payment: checkData
      });
    }

    // Verify that the submitted transaction belongs to this payment
    const verifiedTxid = checkData.transaction?.txid;

    if (!verifiedTxid || verifiedTxid !== txid) {
      return res.status(400).json({
        error: "Transaction ID does not match the Pi payment",
        transactionVerified: false
      });
    }

    // 2. Complete the verified payment
    const completeResponse = await fetch(
      `${paymentUrl}/complete`,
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
    console.error("Pi completion error:", err.message);

    return res.status(500).json({
      error: "Internal payment completion error"
    });
  }
}
