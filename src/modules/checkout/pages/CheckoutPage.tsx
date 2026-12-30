import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Helmet } from "react-helmet-async";
import { useEffect } from "react";

import { useAuth } from "@/modules/auth/context/authContext";
import { useCartStore } from "@/modules/shop/context/cartStore";
import { createOrder, verifyPayment, markOrderFailed } from "../services/orderService";
import { supabase } from "@/lib/supabase";
import { sendOrderPlacedEmails, sendOrderFailedEmails } from "@/lib/email";
import { CheckoutFormData } from "../types";
import { BillingForm } from "../components/BillingForm";
import { OrderSummary } from "../components/OrderSummary";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import Header from "@/components/Header";
import Footer from "@/components/Footer";

const formSchema = z.object({
    firstName: z.string().min(2, "First name is required"),
    lastName: z.string().min(2, "Last name is required"),
    phone: z.string().regex(/^[0-9]{10}$/, "Invalid phone number (10 digits)"),
    email: z.string().email("Invalid email address"),
    address: z.string().min(5, "Address is too short"),
    city: z.string().min(2, "City is required"),
    state: z.string().min(2, "State is required"),
    pincode: z.string().regex(/^[0-9]{6}$/, "Invalid pincode (6 digits)"),
});

import { useLanguage } from "@/contexts/LanguageContext";
import { useTranslation } from "@/hooks/useTranslation";

const CheckoutPage = () => {
    const navigate = useNavigate();
    const { items, clearCart } = useCartStore();
    const { user, loginWithGoogle, updateProfile } = useAuth();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState<'cod' | 'online'>('online');
    const { language } = useLanguage();
    const { t } = useTranslation();

    // ... existing hook logic ...
    const form = useForm<CheckoutFormData>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            firstName: "",
            lastName: "",
            phone: "",
            email: "",
            address: "",
            city: "",
            state: "",
            pincode: "",
        },
    });

    useEffect(() => {
        if (user) {
            form.reset({
                firstName: user.billing?.first_name || user.first_name || "",
                lastName: user.billing?.last_name || user.last_name || "",
                email: user.billing?.email || user.email || "",
                phone: user.billing?.phone || "",
                address: user.billing?.address_1 || "",
                city: user.billing?.city || "",
                state: user.billing?.state || "",
                pincode: user.billing?.postcode || "",
            });
        }
    }, [user, form]);

    const onSubmit = async (data: CheckoutFormData) => {
        if (items.length === 0) {
            toast.error("Your cart is empty");
            return;
        }

        setIsSubmitting(true);

        try {
            // Auto-save billing/shipping address for logged-in users so next checkout is 1-click
            if (user) {
                const addr = {
                    first_name: data.firstName,
                    last_name: data.lastName,
                    address_1: data.address,
                    city: data.city,
                    state: data.state,
                    postcode: data.pincode,
                    country: "IN",
                    email: data.email,
                    phone: data.phone,
                };
                updateProfile({ billing: addr, shipping: addr }).catch(() => {});
            }

            // 1. Create Order (Status: Pending Payment)
            // We set 'set_paid' to false for both scenarios initially.
            // For COD, the backend might handle status, but 'pending' is safe.
            const orderPayload = {
                ...createPayload(data, items),
                payment_method: "razorpay",
                payment_method_title: "Online Payment",
                set_paid: false,
            };

            const response = await createOrder(orderPayload);

            if (!response || !response.id) {
                throw new Error("Invalid order response");
            }

            if (paymentMethod === 'online') {
                // Create a real Razorpay Order ID via Supabase Edge Function using Admin-configured credentials
                const { data: rzpOrderData, error: rzpOrderErr } = await supabase.functions.invoke('create-razorpay-order', {
                    body: {
                        amount: parseFloat(response.total),
                        receipt: `order_${response.id}`,
                    },
                });

                if (rzpOrderErr || !rzpOrderData?.order_id || !rzpOrderData?.key_id) {
                    const errMsg = rzpOrderData?.error || rzpOrderErr?.message || 'Razorpay configuration error. Please check keys in Admin.';
                    toast.error(errMsg);
                    setIsSubmitting(false);
                    return;
                }

                // Initialize Razorpay
                const options = {
                    key: rzpOrderData.key_id,
                    amount: rzpOrderData.amount,
                    currency: "INR",
                    name: "Shri Ram Naam Vishwa Bank",
                    description: `Order #${response.id}`,
                    image: "/android-chrome-192x192.png",
                    order_id: rzpOrderData.order_id,
                    modal: {
                        ondismiss: () => {
                            setIsSubmitting(false);
                        },
                    },

                    handler: async function (razorpayResponse: any) {
                        // Verify and Update Order in WooCommerce (using 'response' from outer scope which is the WC Order)
                        const toastId = toast.loading("Verifying Payment...");

                        try {
                            const paymentId = razorpayResponse.razorpay_payment_id;
                            await verifyPayment(response.id, paymentId);

                            // Send order confirmation emails to Admin & Customer (non-blocking)
                            sendOrderPlacedEmails({
                                orderId: response.id,
                                customerName: `${data.firstName} ${data.lastName}`.trim(),
                                customerEmail: data.email,
                                customerPhone: data.phone,
                                address: `${data.address}, ${data.city}, ${data.state} - ${data.pincode}`,
                                items: items.map((i) => ({
                                    name: i.name,
                                    quantity: i.quantity,
                                    price: i.price,
                                })),
                                total: response.total,
                                paymentId,
                            }).catch((e) => console.warn("Order email notification warning:", e));

                            toast.success("Payment Successful! Order placed.", { id: toastId });
                            clearCart();
                            navigate("/order-success");
                        } catch (err: any) {
                            console.error("Payment verification failed", err);
                            const errorMessage = err.response?.data?.message || err.message || "Unknown error";
                            toast.error(`Payment verification failed: ${errorMessage}`, { id: toastId });
                        }
                    },
                    prefill: {
                        name: `${data.firstName} ${data.lastName}`,
                        email: data.email,
                        contact: data.phone,
                    },
                    notes: {
                        address: `${data.address}, ${data.city}, ${data.state}, ${data.pincode}`
                    },
                    theme: {
                        color: "#F97316", // Primary color (orange)
                    },
                };

                // Load Razorpay Script dynamically if not present
                const loadRazorpay = () => {
                    if ((window as any).Razorpay) {
                        return Promise.resolve(true);
                    }
                    return new Promise((resolve) => {
                        const script = document.createElement("script");
                        script.src = "https://checkout.razorpay.com/v1/checkout.js";
                        script.onload = () => resolve(true);
                        script.onerror = () => resolve(false);
                        document.body.appendChild(script);
                    });
                };

                const isLoaded = await loadRazorpay();
                if (!isLoaded) {
                    toast.error("Razorpay SDK failed to load. Are you online?");
                    setIsSubmitting(false);
                    return;
                }

                const rzp1 = new (window as any).Razorpay(options);
                rzp1.on('payment.failed', function (failEvent: any) {
                    const reason = failEvent?.error?.description || failEvent?.error?.reason || 'Payment declined';
                    markOrderFailed(response.id, reason).catch(() => {});
                    sendOrderFailedEmails({
                        orderId: response.id,
                        customerName: `${data.firstName} ${data.lastName}`.trim(),
                        customerEmail: data.email,
                        customerPhone: data.phone,
                        items: items.map((i) => ({
                            name: i.name,
                            quantity: i.quantity,
                            price: i.price,
                        })),
                        total: response.total,
                        reason,
                    }).catch((e) => console.warn("Failed payment email warning:", e));

                    toast.error(`Payment Failed: ${reason}. Your selected items are still in your cart — you can retry anytime.`);
                    setIsSubmitting(false);
                });

                rzp1.open();
                // We keep isSubmitting true until payment handler closes or succeeds
                // But if they close modal without paying? Handle that:
                // Razorpay doesn't have a specific "close" event easily accessible in all versions without custom UI.
                // For now, we rely on the user to try again or payment.failed.

            }

        } catch (error: any) {
            console.error(error);
            // Better Error Handling
            const msg = error.response?.data?.message || error.message || "Failed to place order.";
            toast.error(`Order Failed: ${msg}`);
        } finally {
            setIsSubmitting(false);
        }
    };

    // Helper to construct payload
    const createPayload = (data: CheckoutFormData, items: any[]) => ({
        customer_id: user?.id || 0,
        billing: {
            first_name: data.firstName,
            last_name: data.lastName,
            address_1: data.address,
            city: data.city,
            state: data.state,
            postcode: data.pincode,
            country: "IN",
            email: data.email,
            phone: data.phone,
        },
        shipping: {
            first_name: data.firstName,
            last_name: data.lastName,
            address_1: data.address,
            city: data.city,
            state: data.state,
            postcode: data.pincode,
            country: "IN",
            shipping_class: "",
            shipping_class_id: 0,
            priority: 0,
            workflow_id: ""
        },
        line_items: items.map((item) => ({
            product_id: item.id,
            quantity: item.quantity,
        })),
    });

    return (
        <div className="min-h-screen flex flex-col">
            <Helmet>
                <title>{language === 'english' ? "Checkout" : "चेकआउट"} - {t.header.organizationName}</title>
                <meta name="description" content={language === 'english' ? "Secure checkout for Shri Ram Naam Vishwa Bank store." : "श्री राम नाम विश्व बैंक स्टोर के लिए सुरक्षित चेकआउट।"} />
            </Helmet>
            <Header />
            <main className="flex-grow container mx-auto px-4 py-8">
                <h1 className="text-3xl font-bold mb-6 text-center text-primary-800">
                    {language === 'english' ? "Checkout" : "चेकआउट"}
                </h1>

                {!user ? (
                    <div className="mb-6 p-4 rounded-xl border border-primary/20 bg-primary/5 flex flex-col sm:flex-row items-center justify-between gap-4">
                        <div className="text-sm text-gray-700 text-center sm:text-left">
                            <p className="font-semibold text-gray-900">
                                {language === 'english' ? "Fast Checkout with Google" : "Google से तेज़ चेकआउट करें"}
                            </p>
                            <p className="text-xs text-gray-600">
                                {language === 'english'
                                    ? "Sign in to auto-fill your name, email, saved address, and track all your orders."
                                    : "अपना नाम, ईमेल और पता ऑटो-फिल करने और ऑर्डर ट्रैक करने के लिए साइन इन करें।"}
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            className="bg-white gap-2 shrink-0"
                            onClick={() => loginWithGoogle('/checkout')}
                        >
                            <svg className="h-4 w-4" viewBox="0 0 24 24">
                                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                            </svg>
                            Continue with Google
                        </Button>
                    </div>
                ) : (
                    <div className="mb-6 px-4 py-2.5 rounded-lg border border-green-200 bg-green-50 text-xs sm:text-sm text-green-800 flex items-center justify-between">
                        <span>
                            {language === 'english' ? "Signed in as" : "लॉग इन ईमेल:"}{" "}
                            <strong>{user.email}</strong> — {language === 'english' ? "just verify your mobile number & address below." : "बस अपना मोबाइल नंबर और पता जांचें।"}
                        </span>
                    </div>
                )}

                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                            {/* Left Column: Billing Details */}
                            <div className="lg:col-span-2 space-y-6">
                                <div className="bg-white p-6 rounded-lg shadow-sm border">
                                    <h2 className="text-xl font-semibold mb-4">Billing & Shipping Details</h2>
                                    <BillingForm />
                                </div>

                                {/* Payment Method Selection */}
                                <div className="bg-white p-6 rounded-lg shadow-sm border">
                                    <h2 className="text-xl font-semibold mb-4">Payment Method</h2>
                                    <div className="space-y-4">
                                        <div onClick={() => setPaymentMethod('online')} className={`cursor-pointer p-4 border rounded-lg flex items-center gap-4 transition-colors ${paymentMethod === 'online' ? 'border-primary bg-primary/5' : 'hover:border-primary/50'}`}>
                                            <div className={`h-4 w-4 rounded-full border flex items-center justify-center ${paymentMethod === 'online' ? 'border-primary' : 'border-gray-400'}`}>
                                                {paymentMethod === 'online' && <div className="h-2 w-2 rounded-full bg-primary" />}
                                            </div>
                                            <div>
                                                <h3 className="font-medium">Online Payment</h3>
                                                <p className="text-sm text-gray-500">Pay via UPI, Cards, NetBanking</p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Right Column: Order Summary */}
                            <div className="lg:col-span-1">
                                <div className="sticky top-24 space-y-6">
                                    <OrderSummary />

                                    <Button
                                        type="submit"
                                        className="w-full text-lg py-6"
                                        disabled={isSubmitting || items.length === 0}
                                    >
                                        {isSubmitting ? (
                                            <>
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                Placing Order...
                                            </>
                                        ) : (
                                            "Place Order (Online)"
                                        )}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </form>
                </Form>
            </main>
            <Footer />
        </div>
    );
};

export default CheckoutPage;
