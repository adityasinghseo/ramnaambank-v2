import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { amount, receipt } = await req.json();
    const amountInPaise = Math.round(Number(amount) * 100);
    if (!amountInPaise || amountInPaise < 100) {
      throw new Error("Invalid order amount");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const [settingsRes, secretsRes] = await Promise.all([
      adminClient.from("store_settings").select("razorpay_key_id").eq("id", 1).single(),
      adminClient.from("admin_secrets").select("razorpay_key_secret").eq("id", 1).single(),
    ]);

    const keyId = settingsRes.data?.razorpay_key_id?.trim();
    const keySecret = secretsRes.data?.razorpay_key_secret?.trim();

    if (!keyId || !keySecret) {
      throw new Error("Razorpay credentials are not configured in Admin Dashboard.");
    }

    const authHeader = "Basic " + btoa(`${keyId}:${keySecret}`);
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountInPaise,
        currency: "INR",
        receipt: receipt || `rcpt_${Date.now()}`,
      }),
    });

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok) {
      throw new Error(rzpData?.error?.description || "Razorpay authentication failed");
    }

    return new Response(
      JSON.stringify({ order_id: rzpData.id, key_id: keyId, amount: rzpData.amount }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || "Failed to create Razorpay order" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
    );
  }
});
