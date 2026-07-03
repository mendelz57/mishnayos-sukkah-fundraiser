const { neon } = require("@neondatabase/serverless");
const SDKConstants = require("authorizenet").Constants;
const ApiControllers = require("authorizenet").APIControllers;
const ApiContracts = require("authorizenet").APIContracts;
const { Resend } = require("resend");

const NOTIFY_EMAIL = "rabbimendel@chabadsola.com";

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid JSON." }) };
  }

  const { name, email, phone, dedication, amount, isMonthly, cardNumber, cardExpiry, cardCVV } = body;

  // Basic validation
  if (!name || !email || !phone || !amount || !cardNumber || !cardExpiry || !cardCVV) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: "All fields are required." }),
    };
  }

  const donationAmount = parseFloat(amount);
  if (isNaN(donationAmount) || donationAmount < 1) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: "Donation amount must be at least $1." }),
    };
  }

  // Parse expiry MM/YY → month + year
  const [expMonth, expYear] = cardExpiry.split("/").map((s) => s.trim());

  // --- Authorize.net charge ---
  const merchantAuth = new ApiContracts.MerchantAuthenticationType();
  merchantAuth.setName(process.env.AUTHORIZENET_API_LOGIN_ID);
  merchantAuth.setTransactionKey(process.env.AUTHORIZENET_TRANSACTION_KEY);

  const creditCard = new ApiContracts.CreditCardType();
  creditCard.setCardNumber(cardNumber.replace(/\s/g, ""));
  creditCard.setExpirationDate(`${expMonth}${expYear.length === 2 ? "20" + expYear : expYear}`);
  creditCard.setCardCode(cardCVV);

  const paymentType = new ApiContracts.PaymentType();
  paymentType.setCreditCard(creditCard);

  const orderDetails = new ApiContracts.OrderType();
  orderDetails.setInvoiceNumber(`GEMARA-${Date.now()}`);
  orderDetails.setDescription("Mishnayos Sukkah Animated Videos Donation");

  const billTo = new ApiContracts.CustomerAddressType();
  billTo.setFirstName(name.split(" ")[0]);
  billTo.setLastName(name.split(" ").slice(1).join(" ") || ".");
  billTo.setEmail(email);

  const transactionRequest = new ApiContracts.TransactionRequestType();
  transactionRequest.setTransactionType(
    ApiContracts.TransactionTypeEnum.AUTHCAPTURETRANSACTION
  );
  transactionRequest.setPayment(paymentType);
  transactionRequest.setOrder(orderDetails);
  transactionRequest.setBillTo(billTo);
  transactionRequest.setAmount(donationAmount.toFixed(2));

  const createRequest = new ApiContracts.CreateTransactionRequest();
  createRequest.setMerchantAuthentication(merchantAuth);
  createRequest.setTransactionRequest(transactionRequest);

  const env =
    process.env.AUTHORIZENET_ENV === "production"
      ? SDKConstants.endpoint.production
      : SDKConstants.endpoint.sandbox;

  const transactionResult = await new Promise((resolve) => {
    const ctrl = new ApiControllers.CreateTransactionController(
      createRequest.getJSON()
    );
    ctrl.setEnvironment(env);
    ctrl.execute(() => {
      const apiResponse = ctrl.getResponse();
      const response = new ApiContracts.CreateTransactionResponse(apiResponse);
      resolve(response);
    });
  });

  const messages = transactionResult.getMessages();
  if (!messages || messages.getResultCode() !== ApiContracts.MessageTypeEnum.OK) {
    const errMsg =
      transactionResult.getTransactionResponse()?.getErrors()?.getError()?.[0]?.getErrorText() ||
      "Payment declined.";
    return {
      statusCode: 402,
      body: JSON.stringify({ error: errMsg }),
    };
  }

  const txResponse = transactionResult.getTransactionResponse();
  if (!txResponse || txResponse.getResponseCode() !== "1") {
    const errMsg = txResponse?.getErrors()?.getError()?.[0]?.getErrorText() || "Payment declined.";
    return {
      statusCode: 402,
      body: JSON.stringify({ error: errMsg }),
    };
  }

  const transactionId = txResponse.getTransId();

  // --- Save to Neon ---
  const sql = neon(process.env.DATABASE_URL);
  await sql`
    INSERT INTO donations (name, email, phone, dedication, amount, is_monthly, transaction_id)
    VALUES (${name}, ${email}, ${phone}, ${dedication || null}, ${donationAmount}, ${!!isMonthly}, ${transactionId})
  `;

  // --- Send emails (admin notification + donor thank-you) ---
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const freq = isMonthly ? "Monthly Recurring" : "One-Time";
    const firstName = name.split(" ")[0];
    const dedicationLine = dedication
      ? `<tr><td style="padding:8px 0;color:#5d6b75;font-weight:600;">In Honor / Memory Of</td><td style="padding:8px 0;">${dedication}</td></tr>`
      : "";
    const dedicationThankYou = dedication
      ? `<p style="margin:0 0 16px;color:#2c4a5a;">Your gift in honor of <strong>${dedication}</strong> will be remembered and cherished.</p>`
      : "";
    const monthlyNote = isMonthly
      ? `<p style="margin:16px 0 0;font-size:13px;color:#6b8899;">Your card will be charged <strong>$${donationAmount.toFixed(2)}</strong> each month. To make any changes, please contact us directly.</p>`
      : "";

    const headerStyle = `background:linear-gradient(135deg,#1a3d4f,#2e6b82);padding:36px 32px;text-align:center;`;
    const footerStyle = `background:#f4f7f9;padding:20px 32px;text-align:center;font-size:12px;color:#6b8899;border-top:1px solid #dce8ed;`;

    await Promise.all([
      // Admin notification
      resend.emails.send({
        from: "Mishnayos Sukkah Fundraiser <onboarding@resend.dev>",
        to: NOTIFY_EMAIL,
        subject: `New Donation: $${donationAmount.toFixed(2)} from ${name}`,
        html: `
          <div style="font-family:sans-serif;max-width:560px;margin:0 auto;border:1px solid #dce8ed;border-radius:12px;overflow:hidden;">
            <div style="${headerStyle}">
              <h1 style="color:#fff;margin:0;font-size:22px;font-weight:600;">New Donation Received</h1>
              <p style="color:rgba(255,255,255,0.8);margin:8px 0 0;font-size:13px;letter-spacing:0.05em;">MISHNAYOS SUKKAH ANIMATED VIDEOS</p>
            </div>
            <div style="padding:28px 32px;background:#fff;">
              <table style="width:100%;border-collapse:collapse;font-size:14px;color:#1a2e3b;">
                <tr><td style="padding:10px 0;color:#6b8899;font-weight:600;border-bottom:1px solid #f0f4f6;">Donor</td><td style="padding:10px 0;font-weight:700;border-bottom:1px solid #f0f4f6;">${name}</td></tr>
                <tr><td style="padding:10px 0;color:#6b8899;font-weight:600;border-bottom:1px solid #f0f4f6;">Amount</td><td style="padding:10px 0;font-weight:800;color:#2e6b82;font-size:20px;border-bottom:1px solid #f0f4f6;">$${donationAmount.toFixed(2)}</td></tr>
                <tr><td style="padding:10px 0;color:#6b8899;font-weight:600;border-bottom:1px solid #f0f4f6;">Frequency</td><td style="padding:10px 0;border-bottom:1px solid #f0f4f6;">${freq}</td></tr>
                <tr><td style="padding:10px 0;color:#6b8899;font-weight:600;border-bottom:1px solid #f0f4f6;">Email</td><td style="padding:10px 0;border-bottom:1px solid #f0f4f6;">${email}</td></tr>
                <tr><td style="padding:10px 0;color:#6b8899;font-weight:600;border-bottom:1px solid #f0f4f6;">Phone</td><td style="padding:10px 0;border-bottom:1px solid #f0f4f6;">${phone}</td></tr>
                ${dedicationLine}
                <tr><td style="padding:10px 0;color:#6b8899;font-weight:600;">Transaction ID</td><td style="padding:10px 0;font-size:12px;color:#aaa;">${transactionId}</td></tr>
              </table>
            </div>
            <div style="${footerStyle}">Chabad of S. La Cienega · chabadsola.com</div>
          </div>
        `,
      }),

      // Donor thank-you
      resend.emails.send({
        from: "Rabbi Mendel <onboarding@resend.dev>",
        to: email,
        subject: `Thank you for your donation, ${firstName}!`,
        html: `
          <div style="font-family:sans-serif;max-width:560px;margin:0 auto;border:1px solid #dce8ed;border-radius:12px;overflow:hidden;">
            <div style="${headerStyle}">
              <h1 style="color:#fff;margin:0;font-size:24px;font-weight:600;">Thank You, ${firstName}!</h1>
              <p style="color:rgba(255,255,255,0.8);margin:8px 0 0;font-size:13px;letter-spacing:0.05em;">MISHNAYOS SUKKAH ANIMATED VIDEOS</p>
            </div>
            <div style="padding:32px;background:#fff;">
              <p style="margin:0 0 16px;color:#2c4a5a;font-size:16px;line-height:1.7;">
                Dear ${firstName},
              </p>
              <p style="margin:0 0 16px;color:#2c4a5a;line-height:1.7;">
                Your generous donation of <strong style="color:#2e6b82;font-size:18px;">$${donationAmount.toFixed(2)}</strong> has been received and we are deeply grateful for your support.
              </p>
              ${dedicationThankYou}
              <p style="margin:0 0 16px;color:#2c4a5a;line-height:1.7;">
                Your contribution helps bring the beauty of Mishnayos Sukkah to life through animated videos, making Torah learning engaging and accessible for children everywhere.
              </p>
              <p style="margin:0 0 24px;color:#2c4a5a;line-height:1.7;">
                May you be blessed with good health, happiness, and much nachas!
              </p>
              <p style="margin:0;color:#2c4a5a;font-weight:600;">
                With much appreciation,<br/>
                Rabbi Mendel<br/>
                <span style="color:#6b8899;font-weight:400;">Chabad of S. La Cienega</span>
              </p>
              ${monthlyNote}
            </div>
            <div style="background:#f4f7f9;padding:16px 32px;border-top:1px solid #dce8ed;">
              <p style="margin:0;font-size:12px;color:#6b8899;text-align:center;">
                Receipt: Transaction #${transactionId} · ${freq} donation of $${donationAmount.toFixed(2)}<br/>
                Questions? Reply to this email or contact us at chabadsola.com
              </p>
            </div>
          </div>
        `,
      }),
    ]);
  } catch (emailErr) {
    console.error("Email notification failed:", emailErr);
  }

  return {
    statusCode: 200,
    body: JSON.stringify({
      success: true,
      message: "Thank you for your donation!",
      transactionId,
    }),
  };
};
