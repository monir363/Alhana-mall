const PiNetwork = require('pi-backend');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { uid } = req.body;
  if (!uid) {
    return res.status(400).json({ error: 'User UID is required' });
  }

  try {
    const pi = new PiNetwork(process.env.PI_API_KEY, process.env.PI_WALLET_SEED);

    const paymentData = {
      amount: 0.1,
      memo: 'Testnet Reward - Alhana Mall',
      metadata: { purpose: 'testnet_a2u' },
      uid: uid,
    };

    const paymentId = await pi.createPayment(paymentData);
    const txid = await pi.submitPayment(paymentId);
    const completedPayment = await pi.completePayment(paymentId, txid);

    return res.status(200).json({ success: true, txid, payment: completedPayment });
  } catch (err) {
    console.error('A2U Error:', err);
    return res.status(500).json({ error: err.message });
  }
}
