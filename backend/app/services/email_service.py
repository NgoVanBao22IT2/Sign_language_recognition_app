import os
import smtplib
import logging
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

logger = logging.getLogger(__name__)

SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "") # Gmail App Password

def send_email_otp(email_address: str, otp_code: str) -> bool:
    """
    Sends an OTP code via Email using SMTP (Gmail).
    If SMTP is not configured, prints the OTP to the console.
    """
    recipient = email_address.strip()
    subject = "[Lumina Sign] Account Verification Code"
    message_body = f"""
    <html>
    <body style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
        <h2 style="color: #4317c6;">Welcome to Lumina Sign!</h2>
        <p>Your verification OTP code is: <strong style="font-size: 20px; color: #4317c6; background-color: #f3efff; padding: 5px 10px; border-radius: 4px;">{otp_code}</strong></p>
        <p>This code is valid for 5 minutes. Please do not share this code with anyone.</p>
        <br/>
        <p>Best regards,</p>
        <p><strong>The Lumina Sign Team</strong></p>
    </body>
    </html>
    """

    if not SMTP_USER or not SMTP_PASSWORD:
        print("\n" + "=" * 50)
        print(" [MOCK EMAIL OTP SENDER]")
        print(f" To: {recipient}")
        print(f" Subject: {subject}")
        print(f" Code: {otp_code}")
        print("=" * 50 + "\n")
        return True

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = SMTP_USER
        msg["To"] = recipient

        part = MIMEText(message_body, "html")
        msg.attach(part)

        # Connect to Gmail SMTP
        server = smtplib.SMTP("smtp.gmail.com", 587)
        server.starttls()
        server.login(SMTP_USER, SMTP_PASSWORD)
        server.sendmail(SMTP_USER, recipient, msg.as_string())
        server.quit()

        logger.info(f"Email OTP sent successfully to {recipient}")
        return True
    except Exception as e:
        logger.error(f"Failed to send Email OTP to {recipient}: {e}")
        # Print fallback to console so developer is not blocked
        print("\n" + "=" * 50)
        print(" [FALLBACK EMAIL OTP SENDER]")
        print(f" To: {recipient}")
        print(f" Code: {otp_code}")
        print(f" Error was: {e}")
        print("=" * 50 + "\n")
        return True
