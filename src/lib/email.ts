import emailjs from "@emailjs/browser";
import { supabase } from "@/lib/supabase";

const SERVICE_ID = "service_cfl8k3r";
const TEMPLATE_ID = "template_hl7vg4e";
// Set VITE_EMAILJS_CUSTOMER_TEMPLATE_ID in .env if you create a separate EmailJS template with To Email = {{to_email}}
const CUSTOMER_TEMPLATE_ID =
  import.meta.env.VITE_EMAILJS_CUSTOMER_TEMPLATE_ID || TEMPLATE_ID;
const PUBLIC_KEY = "iuBDlFyHnBIJ-owDw";
export const ADMIN_EMAIL = "shop.raamnaambank@gmail.com";

interface EmailData {
  name: string;
  email: string;
  message: string;
  phone?: string;
  subject?: string;
  to_email?: string;
}

export const sendEmail = async (data: EmailData, templateId = TEMPLATE_ID) => {
  try {
    const templateParams = {
      name: data.name,
      email: data.email,
      to_email: data.to_email || ADMIN_EMAIL,
      reply_to: ADMIN_EMAIL,
      phone: data.phone || "N/A",
      message: data.message,
      subject: data.subject || "New Inquiry",
    };

    const response = await emailjs.send(
      SERVICE_ID,
      templateId,
      templateParams,
      PUBLIC_KEY
    );
    return response;
  } catch (error) {
    console.error("Email send failed:", error);
    throw error;
  }
};

export const formatMembershipEmail = (formData: any) => {
  return `
=========== New Membership Registration ===========
Name: ${formData.name}
Role: ${formData.role}
Father/Husband Name: ${formData.fatherHusband}
DOB: ${formData.dob}
Phone: ${formData.phone}
Email: ${formData.email}
Address: ${formData.address}
===================================================
  `;
};

export interface OrderEmailPayload {
  orderId: number | string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  address: string;
  items: Array<{ name: string; quantity: number; price: string | number }>;
  total: string | number;
  paymentId: string;
}

export const sendOrderPlacedEmails = async (order: OrderEmailPayload) => {
  const { data, error } = await supabase.functions.invoke("send-order-email", {
    body: {
      type: "order_placed",
      orderId: order.orderId,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      address: order.address,
      items: order.items,
      total: order.total,
      paymentId: order.paymentId,
    },
  });

  if (error) {
    throw error;
  }
  return data;
};

export interface OrderFailedEmailPayload {
  orderId: number | string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  items: Array<{ name: string; quantity: number; price: string | number }>;
  total: string | number;
  reason: string;
}

export const sendOrderFailedEmails = async (payload: OrderFailedEmailPayload) => {
  const { data, error } = await supabase.functions.invoke("send-order-email", {
    body: {
      type: "order_failed",
      orderId: payload.orderId,
      customerName: payload.customerName,
      customerEmail: payload.customerEmail,
      customerPhone: payload.customerPhone,
      items: payload.items,
      total: payload.total,
      reason: payload.reason,
    },
  });

  if (error) {
    throw error;
  }
  return data;
};

export interface OrderStatusEmailPayload {
  orderId: number | string;
  customerName: string;
  customerEmail: string;
  status: string;
  notes?: string;
  total: string | number;
}

export const sendOrderStatusEmail = async (payload: OrderStatusEmailPayload) => {
  const { data, error } = await supabase.functions.invoke("send-order-email", {
    body: {
      type: "order_status",
      orderId: payload.orderId,
      customerName: payload.customerName,
      customerEmail: payload.customerEmail,
      status: payload.status,
      notes: payload.notes,
      total: payload.total,
    },
  });

  if (error) {
    throw error;
  }
  return data;
};
