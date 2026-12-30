import nodemailer from "npm:nodemailer@6.9.16";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface OrderItem {
  name: string;
  quantity: number;
  price: string | number;
}

interface EmailRequest {
  type: "order_placed" | "order_status" | "order_failed";
  orderId: number | string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  address?: string;
  items?: OrderItem[];
  total: string | number;
  paymentId?: string;
  status?: string;
  notes?: string;
  reason?: string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const gmailUser = Deno.env.get("GMAIL_USER") || "shop.raamnaambank@gmail.com";
    const gmailPass = Deno.env.get("GMAIL_APP_PASSWORD");
    if (!gmailPass) {
      throw new Error("Missing GMAIL_APP_PASSWORD secret in Supabase Edge Function");
    }

    const body: EmailRequest = await req.json();
    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    const fromHeader = `"Shri Ram Naam Vishwa Bank" <${gmailUser}>`;

    if (body.type === "order_placed") {
      const itemsHtml = (body.items || [])
        .map(
          (i) =>
            `<li>${i.quantity} &times; ${i.name} — <strong>&#8377;${i.price}</strong></li>`
        )
        .join("");

      // 1. Email to Super Admin
      await transporter.sendMail({
        from: fromHeader,
        to: gmailUser,
        replyTo: body.customerEmail,
        subject: `New Paid Order #${body.orderId} (₹${body.total}) - ${body.customerName}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #ea580c;">New Order Received (#${body.orderId})</h2>
            <p><strong>Customer:</strong> ${body.customerName}</p>
            <p><strong>Email:</strong> ${body.customerEmail}</p>
            <p><strong>Phone:</strong> ${body.customerPhone || "N/A"}</p>
            <p><strong>Address:</strong> ${body.address || "N/A"}</p>
            <p><strong>Razorpay Payment ID:</strong> ${body.paymentId || "N/A"}</p>
            <h3>Items Ordered:</h3>
            <ul>${itemsHtml}</ul>
            <p style="font-size: 18px;"><strong>Total Paid: ₹${body.total}</strong></p>
            <hr />
            <p style="font-size: 12px; color: #666;">Manage this order at <a href="https://ramnaam.in/admin">ramnaam.in/admin</a></p>
          </div>
        `,
      });

      // 2. Confirmation Email to Customer
      if (body.customerEmail) {
        await transporter.sendMail({
          from: fromHeader,
          to: body.customerEmail,
          replyTo: gmailUser,
          subject: `Order Confirmed #${body.orderId} - Shri Ram Naam Vishwa Bank`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #ea580c;">Namaste ${body.customerName},</h2>
              <p>Thank you for your order with <strong>Shri Ram Naam Vishwa Bank</strong>! Your payment has been received and your order is now being processed.</p>
              <p><strong>Order ID:</strong> #${body.orderId}<br />
              <strong>Payment ID:</strong> ${body.paymentId || "N/A"}</p>
              <h3>Order Summary:</h3>
              <ul>${itemsHtml}</ul>
              <p style="font-size: 16px;"><strong>Total Paid: ₹${body.total}</strong></p>
              <p><strong>Shipping Address:</strong> ${body.address || "N/A"}</p>
              <p>You can track your order anytime by logging in at <a href="https://ramnaam.in/profile">ramnaam.in/profile</a> using <strong>${body.customerEmail}</strong>.</p>
              <p style="font-size: 12px; color: #666;">For support, reply to ${gmailUser}.</p>
            </div>
          `,
        });
      }
    } else if (body.type === "order_failed") {
      const itemsHtml = (body.items || [])
        .map(
          (i) =>
            `<li>${i.quantity} &times; ${i.name} — <strong>&#8377;${i.price}</strong></li>`
        )
        .join("");

      // 1. Alert Admin about Failed Payment
      await transporter.sendMail({
        from: fromHeader,
        to: gmailUser,
        replyTo: body.customerEmail,
        subject: `Payment Failed: Order #${body.orderId} (₹${body.total}) - ${body.customerName}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #dc2626;">Payment Failed for Order #${body.orderId}</h2>
            <p><strong>Customer:</strong> ${body.customerName}</p>
            <p><strong>Email:</strong> ${body.customerEmail}</p>
            <p><strong>Phone:</strong> ${body.customerPhone || "N/A"}</p>
            <p><strong>Failure Reason:</strong> ${body.reason || "Payment declined or cancelled"}</p>
            <h3>Selected Items:</h3>
            <ul>${itemsHtml}</ul>
            <p style="font-size: 16px;"><strong>Order Total: ₹${body.total}</strong></p>
            <hr />
            <p style="font-size: 12px; color: #666;">View in <a href="https://ramnaam.in/admin">ramnaam.in/admin</a></p>
          </div>
        `,
      });

      // 2. Notify Customer with Reorder Option
      if (body.customerEmail) {
        await transporter.sendMail({
          from: fromHeader,
          to: body.customerEmail,
          replyTo: gmailUser,
          subject: `Payment Failed for Order #${body.orderId} - Retry Your Order`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #dc2626;">Namaste ${body.customerName},</h2>
              <p>Unfortunately, the payment for your <strong>Order #${body.orderId}</strong> (₹${body.total}) could not be completed.</p>
              <p><strong>Reason:</strong> ${body.reason || "Payment was declined or cancelled."}</p>
              <h3>Your Selected Items:</h3>
              <ul>${itemsHtml}</ul>
              <p>Your selected products are saved! You can reorder the exact same items in one click from your account or checkout:</p>
              <p style="margin: 20px 0;">
                <a href="https://ramnaam.in/profile" style="background-color: #ea580c; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: bold;">Reorder Same Items</a>
              </p>
              <p style="font-size: 12px; color: #666;">If any amount was debited, it will be automatically refunded by your bank within 5–7 business days. For help, reply to ${gmailUser}.</p>
            </div>
          `,
        });
      }
    } else if (body.type === "order_status") {
      const statusText = (body.status || "updated").toUpperCase();

      // Send status update to Customer
      if (body.customerEmail) {
        await transporter.sendMail({
          from: fromHeader,
          to: body.customerEmail,
          replyTo: gmailUser,
          subject: `Order #${body.orderId} Status Updated: ${statusText}`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #ea580c;">Namaste ${body.customerName},</h2>
              <p>There is an update on your <strong>Order #${body.orderId}</strong> (₹${body.total}):</p>
              <p style="font-size: 16px;"><strong>Current Status:</strong> <span style="color: #ea580c;">${statusText}</span></p>
              ${body.notes ? `<p style="background: #fff7ed; border-left: 4px solid #ea580c; padding: 10px;"><strong>Tracking / Note:</strong> ${body.notes}</p>` : ""}
              <p>View your order details anytime at <a href="https://ramnaam.in/profile">ramnaam.in/profile</a>.</p>
              <p style="font-size: 12px; color: #666;">For support, reply to ${gmailUser}.</p>
            </div>
          `,
        });
      }
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (err: any) {
    console.error("send-order-email error:", err);
    return new Response(JSON.stringify({ error: err.message || "Email failed" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
