import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Package, Search, Eye, FileText, ArrowLeft, ShoppingBag, Lock } from 'lucide-react';
// RotateCcw // TEMP-DISABLED(exchange-return-refund): only used by the disabled Exchange button
import { useShop } from '../../context/ShopContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { InvoiceModal } from '../../components/common/InvoiceModal';
import { OrderCardSkeleton } from '../../components/ui/OrderCardSkeleton';
import { OrderCardReviewSwap } from '../../components/reviews/OrderCardReviewSwap';
import { formatUserFacingStatus, formatUserFacingPaymentStatus } from '../../utils/userFacingText';
import { ItemVariantMeta } from '../../components/common/ItemVariantMeta';
// TEMP-DISABLED(exchange-return-refund): only used by the disabled Exchange button
// import { getExchangeEligibility } from '../../utils/exchangeEligibility';
// import { AddressSlipButton } from '../../components/common/AddressSlipButton';
import { canDownloadInvoice } from '../../utils/addressSlipEligibility';
import { useOrderPayment, orderNeedsPayment } from '../../hooks/useOrderPayment';
import type { Order } from '../../types';

/* TEMP-DISABLED(exchange-return-refund): exchange/return not offered for now
const canRequestExchange = (order: Order): boolean => {
  const eligibility = getExchangeEligibility(order);
  return eligibility.eligible || !!eligibility.deliveryDateUnknown;
};
END TEMP-DISABLED(exchange-return-refund) */

const isShippedOrLater = (status: Order['orderStatus']): boolean =>
  status === 'Shipped' || status === 'Out for Delivery' || status === 'Delivered';

export const AccountOrdersPage: React.FC = () => {
  const { orders, formatPrice, formatExactPrice, invoiceOrder, setInvoiceOrder, addToCart, refreshOrders, isLoadingOrders, customer, showToast } = useShop();
  const { payForOrder } = useOrderPayment();
  // Which order's popup is currently open — only that order's button shows the loading state
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);

  useEffect(() => {
    refreshOrders();
  }, [refreshOrders]);
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const navigate = useNavigate();

  const handlePayNow = async (order: Order) => {
    setPayingOrderId(order.id);
    try {
      const outcome = await payForOrder(order.id, {
        retry: true,
        purchase: {
          value: order.total,
          currency: 'INR',
          num_items: order.items.reduce((n, i) => n + i.quantity, 0),
          content_ids: order.items.map(i => i.sku || i.product.id),
          content_type: 'product',
        },
        description: `Order ${order.orderNumber}`,
        prefill: {
          name: customer?.name,
          email: customer?.email,
          contact: typeof customer?.phone === 'string' ? customer.phone.replace(/\s+/g, '') : undefined,
        },
      });
      if (outcome.ok === false) {
        // 'failed' already got an immediate toast from useOrderPayment's payment.failed handler
        if (outcome.reason !== 'failed') showToast(outcome.message, outcome.reason === 'dismissed' ? 'info' : 'error');
      } else {
        showToast('Payment successful. Thank you!', 'success');
      }
      refreshOrders();
    } finally {
      setPayingOrderId(null);
    }
  };

  const statuses = ['All', 'Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];

  const filteredOrders = orders.filter(order => {
    const matchesFilter = filterStatus === 'All' || order.orderStatus === filterStatus;
    const matchesSearch =
      order.orderNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.items.some(item => item.product.name.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesFilter && matchesSearch;
  });

  return (
    <>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 space-y-8 print:hidden">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-allura-border/60 pb-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-sans text-allura-muted mb-1">
              <Link to="/account" className="hover:text-allura-text transition-colors flex items-center gap-1">
                <ArrowLeft size={13} />
                <span>Back to Account</span>
              </Link>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl text-allura-text font-normal">
              My Orders
            </h1>
            {/* TEMP-DISABLED(exchange-return-refund): original text promised exchanges
            <p className="text-xs font-sans text-allura-muted mt-1">
              Track, view invoices, or request size exchanges for your boutique garments.
            </p>
            END TEMP-DISABLED(exchange-return-refund) */}
            {/* TEMP-REPLACEMENT(exchange-return-refund): removed the exchange promise */}
            <p className="text-xs font-sans text-allura-muted mt-1">
              Track your orders and download invoices for your boutique garments.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-allura-muted" />
              <input
                type="text"
                placeholder="Search by order or product..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 bg-allura-card border border-allura-border rounded-xl text-xs font-sans text-allura-text focus:outline-none focus:border-allura-gold w-56 sm:w-64"
              />
            </div>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex gap-2 overflow-x-auto pb-2 border-b border-allura-border/40">
          {statuses.map(status => (
            <button
              key={status}
              onClick={() => setFilterStatus(status)}
              className={`px-4 py-2 rounded-full text-xs font-sans font-semibold transition-colors whitespace-nowrap ${filterStatus === status
                  ? 'bg-allura-darkBrown text-white shadow-xs'
                  : 'bg-allura-card text-allura-muted hover:text-allura-text border border-allura-border'
                }`}
            >
              {status}
            </button>
          ))}
        </div>

        {/* Orders List */}
        {isLoadingOrders && orders.length === 0 ? (
          <OrderCardSkeleton count={3} />
        ) : filteredOrders.length === 0 ? (
          <div className="bg-allura-card border border-allura-border rounded-2xl p-12 text-center space-y-4 shadow-subtle">
            <div className="w-14 h-14 rounded-full bg-allura-bgSecondary text-allura-goldDark flex items-center justify-center mx-auto">
              <Package size={28} />
            </div>
            <h3 className="font-serif text-xl text-allura-text">No orders found</h3>
            <p className="text-xs font-sans text-allura-muted max-w-sm mx-auto">
              {searchQuery || filterStatus !== 'All'
                ? 'Try changing your filter selection or search query.'
                : 'You haven’t placed any handcrafted orders yet. Explore our newest atelier arrivals.'}
            </p>
            <Link
              to="/shop"
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-allura-darkBrown hover:bg-allura-softBrown text-white text-xs font-sans font-bold tracking-wider uppercase rounded-xl transition-colors shadow-sm mt-2"
            >
              <ShoppingBag size={14} />
              <span>Start Shopping</span>
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredOrders.map(order => {
              const isCancelled = /cancell?ed/i.test(String(order.orderStatus || ''));
              return (
                <div
                  key={order.id}
                  className={`bg-allura-card rounded-2xl p-5 sm:p-6 shadow-subtle space-y-5 transition-colors ${isCancelled
                      ? 'border border-rose-300 ring-1 ring-rose-200/50 hover:border-rose-400'
                      : 'border border-allura-border hover:border-allura-gold/60'
                    }`}
                >
                  {/* Order Card Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-allura-border/60 text-xs font-sans">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-serif text-base font-bold text-allura-darkBrown">
                        {order.orderNumber}
                      </span>
                      <span className="text-stone-300">•</span>
                      <span className="text-allura-muted">{order.date}</span>
                      <span className="text-stone-300">•</span>
                      <StatusBadge status={formatUserFacingStatus(order.orderStatus)} />
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-allura-muted">Total:</span>
                      <span className="font-serif text-base font-bold text-allura-darkBrown">
                        {formatExactPrice(order.total)}
                      </span>
                      <StatusBadge status={formatUserFacingPaymentStatus(order.paymentStatus)} size="sm" />
                    </div>
                  </div>

                  {/* Order Items */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {order.items.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-4 bg-allura-bg/40 p-3 rounded-xl border border-allura-border/40">
                        <img
                          src={item.product.images.primary}
                          alt={item.product.name}
                          className="w-16 h-20 object-cover rounded-lg bg-allura-bgSecondary flex-shrink-0"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <h4 className="font-serif text-sm font-normal text-allura-text truncate">
                            {item.product.name}
                          </h4>
                          <ItemVariantMeta size={item.selectedSize} color={item.selectedColor} />
                          <p className="text-xs font-sans font-bold text-allura-darkBrown">
                            {formatPrice(item.unitPrice)} {item.quantity > 1 && `× ${item.quantity}`}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Order Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-allura-border/60">
                    <div className="text-xs font-sans text-allura-muted flex items-center gap-1.5 min-w-0">
                      <Package size={14} className={`shrink-0 ${isCancelled ? 'text-rose-600' : 'text-allura-goldDark'}`} />
                      <span className="break-words">
                        {isCancelled ? (
                          <span className="text-rose-700 font-semibold">Order was cancelled</span>
                        ) : !isShippedOrLater(order.orderStatus) ? (
                          <span>Preparing your order</span>
                        ) : order.tracking?.awb ? (
                          <>
                            Courier: <strong>{order.tracking.courier || '—'}</strong> (Tracking No.:{' '}
                            <strong className="font-mono">{order.tracking.awb}</strong>)
                          </>
                        ) : (
                          <span>Tracking details will be updated soon.</span>
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/account/orders/${order.id}`}
                        className="px-3.5 py-1.5 rounded-lg border border-allura-border text-xs font-sans font-semibold text-allura-text hover:bg-allura-bgSecondary transition-colors flex items-center gap-1.5"
                      >
                        <Eye size={13} />
                        <span>View Details</span>
                      </Link>

                      {orderNeedsPayment(order) && (
                        <button
                          onClick={() => handlePayNow(order)}
                          disabled={payingOrderId === order.id}
                          className="px-3.5 py-1.5 rounded-lg bg-allura-darkBrown hover:bg-allura-goldDark text-white text-xs font-sans font-bold transition-colors flex items-center gap-1.5 disabled:opacity-60"
                        >
                          <Lock size={13} />
                          <span>
                            {payingOrderId === order.id
                              ? 'Opening payment…'
                              : order.paymentStatus === 'Failed'
                              ? 'Retry Payment'
                              : 'Pay Now'}
                          </span>
                        </button>
                      )}

                      <OrderCardReviewSwap order={order} buttonClassName="px-3.5 py-1.5 rounded-lg bg-allura-gold/15 text-allura-goldDark border border-allura-gold/30 text-xs font-sans font-bold hover:bg-allura-gold/25 transition-colors flex items-center gap-1.5">
                        <Link
                          to={`/account/orders/${order.id}/tracking`}
                          className="px-3.5 py-1.5 rounded-lg bg-allura-gold/15 text-allura-goldDark border border-allura-gold/30 text-xs font-sans font-bold hover:bg-allura-gold/25 transition-colors flex items-center gap-1.5"
                        >
                          <Package size={13} />
                          <span>Track Order</span>
                        </Link>
                      </OrderCardReviewSwap>

                      {canDownloadInvoice(order) || !!order.invoiceNumber ? (
                        <button
                          onClick={() => setInvoiceOrder(order)}
                          className="px-3.5 py-1.5 rounded-lg border border-allura-border text-xs font-sans text-allura-muted hover:text-allura-text hover:bg-allura-bgSecondary transition-colors flex items-center gap-1.5"
                        >
                          <FileText size={13} />
                          <span>Invoice</span>
                        </button>
                      ) : (
                        <button
                          disabled
                          title="Invoice and address slip will be available once payment is confirmed."
                          className="px-3.5 py-1.5 rounded-lg border border-allura-border text-xs font-sans text-allura-muted opacity-60 cursor-not-allowed flex items-center gap-1.5"
                        >
                          <FileText size={13} />
                          <span>Invoice</span>
                        </button>
                      )}

                      {/* Address slip download button (temporarily commented out) */}
                      {/* <AddressSlipButton order={order} variant="list" /> */}

                      {/* TEMP-DISABLED(exchange-return-refund): exchange/return not offered for now
                      {canRequestExchange(order) && (
                        <Link
                          to={
                            // One product: open its request directly; several: pick the product on the order page
                            order.items.length === 1
                              ? `/account/orders/${order.id}/return?item=0`
                              : `/account/orders/${order.id}`
                          }
                          className="px-3.5 py-1.5 rounded-lg border border-allura-border text-xs font-sans text-amber-800 hover:bg-amber-50 transition-colors flex items-center gap-1.5"
                        >
                          <RotateCcw size={13} />
                          <span>Exchange</span>
                        </Link>
                      )}
                      END TEMP-DISABLED(exchange-return-refund) */}

                      <button
                        onClick={() => {
                          const firstItem = order.items[0];
                          if (firstItem) {
                            addToCart(firstItem.product, firstItem.selectedSize, firstItem.selectedColor);
                            navigate('/cart');
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-allura-darkBrown text-white text-xs font-sans font-bold hover:bg-allura-softBrown transition-colors"
                      >
                        Buy Again
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

      </div>

      {/* Printable Invoice Modal */}
      <InvoiceModal order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />
    </>
  );
};
