import { supabase } from '@/lib/supabase';
import { OrderPayload } from '../types';
import { Order } from '@/modules/auth/types';

export const createOrder = async (orderData: OrderPayload) => {
  const { data, error } = await supabase.rpc('create_checkout_order', {
    p_billing: orderData.billing,
    p_shipping: orderData.shipping,
    p_items: orderData.line_items,
    p_payment_method: orderData.payment_method || 'razorpay',
    p_payment_method_title: orderData.payment_method_title || 'Online Payment',
  });

  if (error) {
    console.error('Error creating order in Supabase:', error);
    throw error;
  }

  return data as { id: number; total: string; currency: string; status: string };
};

export const verifyPayment = async (orderId: number, paymentId: string) => {
  if (!orderId) {
    throw new Error('Invalid order ID: ' + orderId);
  }

  const { data, error } = await supabase.rpc('mark_order_paid', {
    p_order_id: orderId,
    p_payment_id: paymentId,
  });

  if (error) {
    console.error('Error verifying payment in Supabase:', error);
    throw error;
  }

  return data;
};

export const markOrderFailed = async (orderId: number, reason: string) => {
  if (!orderId) return;
  const { error } = await supabase.rpc('mark_order_failed', {
    p_order_id: orderId,
    p_reason: reason || 'Payment failed',
  });
  if (error) {
    console.warn('Error marking order failed:', error);
  }
};

export const getOrdersByCustomer = async (
  _customerId: string | number,
  _email?: string
): Promise<Order[]> => {
  const { data, error } = await supabase
    .from('orders')
    .select(`
      id,
      status,
      created_at,
      total,
      currency,
      is_paid,
      transaction_id,
      notes,
      order_items (
        id,
        product_id,
        product_name,
        quantity,
        total
      )
    `)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    console.error('Error fetching customer orders from Supabase:', error);
    throw error;
  }

  return (data || []).map((order: any) => ({
    id: order.id,
    status: order.status,
    date_created: order.created_at,
    total: String(order.total ?? '0.00'),
    currency: order.currency || 'INR',
    is_paid: order.is_paid,
    transaction_id: order.transaction_id,
    notes: order.notes,
    line_items: (order.order_items || []).map((item: any) => ({
      id: item.id,
      name: item.product_name,
      product_id: item.product_id || 0,
      quantity: item.quantity,
      total: String(item.total ?? '0.00'),
    })),
  }));
};
