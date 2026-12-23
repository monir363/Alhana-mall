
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

    if (!apiKey || !uid || !accessToken) {
      return res.status(400).json({
        success: false,
        error: "Missing required configuration"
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

    const userData = await userResponse.json();

    if (!userResponse.ok || userData.uid !== uid) {
      return res.status(401).json({
        success: false,
        error: "Pi user verification failed"
      });
    }

    // 2. Read incomplete A2U payments
    const response = await fetch(
      "https://api.minepi.com/v2/payments/incomplete_server_payments",
      {
        method: "GET",
        headers: {
          Authorization: `Key ${apiKey}`,
          "Content-Type": "application/json"
        }
      }
    );

    const data = await response.json();

    console.log(
      "PI INCOMPLETE PAYMENTS RESPONSE:",
      JSON.stringify(data)
    );

    if (!response.ok) {
      return res.status(502).json({
        success: false,
        error: "Pi API request failed",
        status: response.status
      });
    }

    // 3. Read the documented response structure
    const payments = data.incomplete_server_payments;

    if (!Array.isArray(payments)) {
      return res.status(502).json({
        success: false,
        error: "Unexpected Pi API response format"
      });
    }

    // 4. Find the existing payment
    const pending = payments.find(
      payment =>
        payment.identifier === "AXL40pKn0v4wQOporXqpz6YBate8"
    );

    if (!pending) {
      return res.status(200).json({
        success: true,
        found: false,
        count: payments.length,
        message: "Payment not found. No payment was created.",
        payments: payments.map(payment => ({
          identifier: payment.identifier,
          amount: payment.amount,
          direction: payment.direction,
          network: payment.network,
          status: payment.status
        }))
      });
    }

    // 5. Return safe diagnostic information only
    return res.status(200).json({
      success: true,
      found: true,
      payment: {
        identifier: pending.identifier,
        amount: pending.amount,
        direction: pending.direction,
        network: pending.network,
        purpose: pending.metadata?.purpose,
        sameUser: pending.user_uid === uid,
        transaction: pending.transaction,
        status: pending.status
      }
    });

  } catch (error) {
    console.error("A2U READ ONLY ERROR:", {
      message: error.message,
      status: error.response?.status || null,
      response: error.response?.data || null
    });

    return res.status(500).json({
      success: false,
      error: "Diagnostic request failed"
    });
  }
}
