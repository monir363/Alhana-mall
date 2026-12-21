
import PiNetwork from 'pi-backend';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { uid } = req.body;
  if (!uid) {
    return res.status(400).json({ error: 'User UID is required' });
  }

  try {
    // التحقق من وجود المفاتيح في إعدادات السيرفر
    if (!process.env.PI_API_KEY || !process.env.PI_WALLET_SEED) {
      throw new Error('Missing PI_API_KEY or PI_WALLET_SEED in environment variables');
    }

    // استدعاء الكلاس بشكل صحيح سواء كان عبر default أو مباشرة
    const PiClient = PiNetwork.default || PiNetwork;
    const pi = new PiClient(process.env.PI_API_KEY, process.env.PI_WALLET_SEED);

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
