import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Order } from "@/modules/auth/types";
import { getOrdersByCustomer } from "@/modules/checkout/services/orderService";
import { useCartStore } from "@/modules/shop/context/cartStore";
import { supabase } from "@/lib/supabase";
import { Product } from "@/modules/shop/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, Package, RotateCcw } from "lucide-react";
import { toast } from "sonner";

interface OrderListProps {
    customerId: string | number;
    email?: string;
}

export const OrderList = ({ customerId, email }: OrderListProps) => {
    const [orders, setOrders] = useState<Order[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [reorderingId, setReorderingId] = useState<number | null>(null);
    const { clearCart, addToCart } = useCartStore();
    const navigate = useNavigate();

    useEffect(() => {
        const fetchOrders = async () => {
            try {
                const data = await getOrdersByCustomer(customerId, email);
                setOrders(data);
            } catch (error) {
                console.error("Failed to fetch orders", error);
            } finally {
                setIsLoading(false);
            }
        };

        if (customerId || email) {
            fetchOrders();
        }
    }, [customerId, email]);

    const handleReorder = async (order: Order) => {
        const productIds = order.line_items.map((i) => i.product_id).filter(Boolean);
        if (productIds.length === 0) {
            toast.error("No reorderable products found in this order.");
            return;
        }
        setReorderingId(order.id);
        try {
            const { data, error } = await supabase
                .from("products")
                .select("*")
                .in("id", productIds)
                .eq("status", "publish");

            if (error) throw error;
            if (!data || data.length === 0) {
                toast.error("These products are currently unavailable.");
                return;
            }

            clearCart();
            for (const item of order.line_items) {
                const row = data.find((p: any) => p.id === item.product_id);
                if (row) {
                    const mapped: Product = {
                        id: row.id,
                        name: row.name,
                        slug: row.slug,
                        permalink: `/product/${row.slug}`,
                        price: String(row.price ?? 0),
                        regular_price: String(row.regular_price ?? row.price ?? 0),
                        sale_price: row.sale_price != null ? String(row.sale_price) : "",
                        images: row.image_url ? [{ id: 1, src: row.image_url, alt: row.name }] : [],
                        description: row.description || "",
                        short_description: row.short_description || "",
                        categories: [],
                        stock_status: row.stock_status || "instock",
                    };
                    for (let q = 0; q < (item.quantity || 1); q++) {
                        addToCart(mapped);
                    }
                }
            }
            toast.success("Items restored to your cart!");
            navigate("/checkout");
        } catch (err: any) {
            toast.error(err.message || "Failed to reorder items");
        } finally {
            setReorderingId(null);
        }
    };

    if (isLoading) {
        return <div className="flex justify-center p-8"><Loader2 className="animate-spin text-primary" /></div>;
    }

    if (orders.length === 0) {
        return (
            <div className="text-center py-8 text-gray-500">
                <Package className="h-12 w-12 mx-auto mb-2 opacity-20" />
                <p>No orders found.</p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {orders.map((order) => (
                <div key={order.id} className="border rounded-lg p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:shadow-sm transition-shadow">
                    <div>
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <h3 className="font-semibold">Order #{order.id}</h3>
                            <Badge variant={order.status === 'completed' ? 'default' : 'secondary'} className={`capitalize ${order.status === 'completed' ? 'bg-green-600' : ''}`}>
                                {order.status}
                            </Badge>
                            {order.is_paid !== undefined && (
                                <Badge variant="outline" className={order.is_paid ? 'border-green-600 text-green-700' : ''}>
                                    {order.is_paid ? 'Paid' : 'Pending Payment'}
                                </Badge>
                            )}
                        </div>
                        <p className="text-sm text-gray-500">
                            {new Date(order.date_created).toLocaleString()}
                        </p>
                        <div className="mt-2 text-sm">
                            {order.line_items.map(item => (
                                <div key={item.id} className="text-gray-700">
                                    {item.quantity} × {item.name}
                                </div>
                            ))}
                        </div>
                        {order.notes && (
                            <p className="mt-2 text-xs bg-primary/5 border border-primary/20 rounded px-2.5 py-1.5 text-gray-700">
                                <strong>Update:</strong> {order.notes}
                            </p>
                        )}
                    </div>
                    <div className="flex md:flex-col items-end justify-between gap-2 w-full md:w-auto">
                        <div className="text-right">
                            <p className="font-bold text-lg">₹{order.total}</p>
                            <p className="text-xs text-gray-500">{order.currency}</p>
                        </div>
                        <Button
                            size="sm"
                            variant={order.status === 'failed' || order.status === 'pending' ? 'default' : 'outline'}
                            className="gap-1.5"
                            disabled={reorderingId === order.id}
                            onClick={() => handleReorder(order)}
                        >
                            {reorderingId === order.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                            )}
                            {order.status === 'failed' || order.status === 'pending' ? 'Retry / Reorder' : 'Reorder'}
                        </Button>
                    </div>
                </div>
            ))}
        </div>
    );
};
