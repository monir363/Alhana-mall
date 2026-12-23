
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  const { uid } = req.body || {};

  if (!uid) {
    return res.status(400).json({
      error: "User UID is required"
    });
  }

  const apiKey = process.env.PI_API_KEY;
  const walletSeed = process.env.PI_WALLET_SEED;

  if (!apiKey || !walletSeed) {
    return res.status(500).json({
      error: "Missing server environment variables"
    });
  }

  try {
    const response = await fetch(
      "https://api.minepi.com/v2/payments",
      {
        method: "POST",
        headers: {
          "Authorization": `Key ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          payment: {
            amount: 0.1,
            memo: "Alhana Mall Testnet Reward",
            metadata: {
              purpose: "testnet_a2u"
            },
            uid: uid
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Pi API error:", response.status, data);

      return res.status(response.status).json({
        success: false,
        error: data
      });
    }

    return res.status(200).json({
      success: true,
      payment: data
    });

  } catch (error) {
    console.error("A2U request error:", error.message);

    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}
