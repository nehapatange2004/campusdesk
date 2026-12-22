// utils/sendEmail.js
import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
    pool: true,          // Reuses open SMTP connections instead of reconnecting
    maxConnections: 5,   // Max simultaneous connections to the mail server
    maxMessages: 100,    // Max emails sent per connection before refreshing
    service: "gmail",
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
    },
});


export const sendEmail = async ({ to, subject, text, html }) => {
    const mailOptions = {
        from: `"CampusDesk" <${process.env.EMAIL_USER}>`,
        to,
        subject,
        text,
        html,
    };
    // console.log("Sending with options:", mailOptions);

    return await transporter.sendMail(mailOptions);
};

export const passwordInvite = ({name, text, inviteLink}) => {
    return `
                
                    <html>
                    <head>
                    <meta charset="UTF-8" />
                    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                    </head>
                    <body style="margin: 0; padding: 0; background-color: #f3d8af; font-family: Arial, sans-serif;">
                    <table width="100%" cellpadding="0" cellspacing="0" style="padding: 40px 20px;">
                        <tr>
                        <td align="center">
                            <table width="100%" max-width="520" cellpadding="0" cellspacing="0" style="max-width: 520px; background-color: #ffffff; border-radius: 8px; padding: 32px; box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
                            <tr>
                                <td style="text-align: center; padding-bottom: 20px;">
                                <h2 style="margin: 0; color: #a14e00; font-size: 22px;">CampusDesk</h2>
                                </td>
                            </tr>
                            <tr>
                                <td style="color: #a14e00; font-size: 16px; line-height: 1.6; padding-bottom: 24px;">
                                <p style="margin: 0 0 12px 0;">Hello, ${name}</p>
                                <p style="margin: 0;">${text}</p>
                                </td>
                            </tr>
                            <tr>
                                <td align="center" style="padding-bottom: 24px;">
                                <a href="${inviteLink}" style="display: inline-block; background-color: #a14e00; color: #ffffff; text-decoration: none; font-weight: bold; font-size: 15px; padding: 12px 28px; border-radius: 6px;">
                                    Set Your Password
                                </a>
                                </td>
                            </tr>
                            <tr>
                                <td style="color: #64748b; font-size: 13px; line-height: 1.5; border-top: 1px solid #e2e8f0; padding-top: 16px;">
                                <p style="margin: 0;">If the button doesn't work, copy and paste this link into your browser:</p>
                                <p style="margin: 6px 0 0 0; word-break: break-all; color: #a14e00;">${inviteLink}</p>
                                </td>
                            </tr>
                            </table>
                        </td>
                        </tr>
                    </table>
                    </body>
                    </html>

    `
}
