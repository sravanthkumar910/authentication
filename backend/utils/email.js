const nodemailer = require("nodemailer");

const isEmailConfigured = Boolean(process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASS);
const transporter = isEmailConfigured
  ? nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: Number(process.env.EMAIL_PORT || 587),
      secure: false,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    })
  : null;

const sendMailWithFallback = async (mailOptions, otp = null) => {
  if (!transporter) {
    const preview = otp ? `OTP for ${mailOptions.to}: ${otp}` : `Email for ${mailOptions.to}`;
    console.warn("[EMAIL] SMTP is not configured. Skipping email delivery.", preview);
    return { skipped: true, devOtp: otp };
  }

  await transporter.sendMail(mailOptions);
  return { skipped: false };
};

// Send OTP Email
const sendOTPEmail = async (email, otp, username) => {
  const mailOptions = {
    from: `"AuthApp Security" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: "Your One-Time Password (OTP) - AuthApp",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: #f9f9f9;">
        <div style="background: #1a1a2e; padding: 30px; border-radius: 10px; text-align: center;">
          <h1 style="color: #e94560; margin: 0;">AuthApp</h1>
          <p style="color: #aaa; font-size: 14px;">Secure Authentication System</p>
        </div>
        <div style="background: white; padding: 30px; border-radius: 10px; margin-top: 20px;">
          <h2 style="color: #333;">Hello, ${username}!</h2>
          <p style="color: #666;">Your One-Time Password for login verification:</p>
          <div style="background: #f0f0f0; border-radius: 8px; padding: 20px; text-align: center; margin: 20px 0;">
            <span style="font-size: 36px; font-weight: bold; letter-spacing: 8px; color: #1a1a2e;">${otp}</span>
          </div>
          <p style="color: #e94560; font-weight: bold;">⏱ This OTP expires in ${process.env.OTP_EXPIRE_MINUTES || 10} minutes.</p>
          <p style="color: #999; font-size: 12px;">If you didn't request this, please ignore this email and secure your account.</p>
        </div>
      </div>
    `,
  };

  return sendMailWithFallback(mailOptions, otp);
};

// Send Welcome Email
const sendWelcomeEmail = async (email, username) => {
  const mailOptions = {
    from: `"AuthApp" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: "Welcome to AuthApp!",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: #1a1a2e; padding: 30px; border-radius: 10px; text-align: center;">
          <h1 style="color: #e94560;">Welcome to AuthApp!</h1>
          <p style="color: #aaa;">Hi <strong style="color:white">${username}</strong>, your account has been created.</p>
          <p style="color: #aaa; font-size: 14px;">You now have access to all authentication features including MFA, Face Recognition, and Passkeys.</p>
        </div>
      </div>
    `,
  };

  return sendMailWithFallback(mailOptions);
};

module.exports = { sendOTPEmail, sendWelcomeEmail };
