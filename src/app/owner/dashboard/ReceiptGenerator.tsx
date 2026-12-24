'use client';

import React, { useRef, useState } from 'react';
import { currencyMap, getCountryCode } from '@/lib/currency';
import { useTranslation } from './LangContext';
import { usePublicLang } from '@/lib/i18n/PublicLang';
import { Printer, FileText, X, Share2, Copy } from 'lucide-react';
import styles from './ReceiptGenerator.module.css';

export interface ReceiptItem {
  name: string;
  quantity: number;
  price: number;
  total: number;
}

export interface ReceiptTheme {
  id?: string;
  name?: string;
  primaryColor?: string;
  secondaryColor?: string;
  textColor?: string;
  backgroundColor?: string;
  fontSize?: 'small' | 'medium' | 'large' | string;
  showLogo?: boolean;
  showBusinessAddress?: boolean;
  showCustomerDetails?: boolean;
  showBarcode?: boolean;
  customHeader?: string;
  customFooter?: string;
  logoUrl?: string;
}

export interface ReceiptData {
  businessName: string;
  businessAddress?: string;
  businessPhone?: string;
  customerName?: string;
  customerPhone?: string;
  saleNumber: string;
  date: string;
  items: ReceiptItem[];
  subtotal: number;
  amountPaid: number;
  outstandingBalance: number;
  paymentMethod: string;
  sourceLocation?: string;
  logoUrl?: string;
  theme?: ReceiptTheme | null;
  /** Who recorded / sold this sale (owner or staff name from settings/session) */
  soldBy?: string;
  /** Display currency symbol or code */
  currency?: string;
}

interface ReceiptGeneratorProps {
  receiptData: ReceiptData;
  onClose: () => void;
  isWholesale?: boolean;
  receiptType?: 'supermarket' | 'invoice';
}

const FONT_SIZE_MAP: Record<string, string> = {
  small: '11px',
  medium: '12.5px',
  large: '14px',
};

function normalizeTheme(theme?: ReceiptTheme | null): Required<
  Pick<
    ReceiptTheme,
    | 'primaryColor'
    | 'secondaryColor'
    | 'textColor'
    | 'backgroundColor'
    | 'fontSize'
    | 'showLogo'
    | 'showBusinessAddress'
    | 'showCustomerDetails'
    | 'showBarcode'
  >
> &
  Pick<ReceiptTheme, 'customHeader' | 'customFooter' | 'logoUrl'> {
  return {
    primaryColor: theme?.primaryColor || '#111827',
    secondaryColor: theme?.secondaryColor || '#6b7280',
    textColor: theme?.textColor || '#111827',
    backgroundColor: theme?.backgroundColor || '#ffffff',
    fontSize: theme?.fontSize || 'medium',
    showLogo: theme?.showLogo !== false,
    showBusinessAddress: theme?.showBusinessAddress !== false,
    showCustomerDetails: theme?.showCustomerDetails !== false,
    showBarcode: theme?.showBarcode === true,
    customHeader: theme?.customHeader,
    customFooter: theme?.customFooter,
    logoUrl: theme?.logoUrl,
  };
}

export function ReceiptGenerator({
  receiptData,
  onClose,
  isWholesale = false,
  receiptType = 'supermarket',
}: ReceiptGeneratorProps) {
  // Language follows the selected language; business, product and
  // customer data and amounts are never translated. The owner dashboard
  // provides LangContext, while the staff portal (which also renders this
  // receipt) provides PublicLang instead — useTranslation throws without
  // its provider, so fall back to the public language there. Both hooks
  // run unconditionally on every render, keeping hook order stable.
  let dashboardLang: ReturnType<typeof useTranslation> | null = null;
  try {
    dashboardLang = useTranslation();
  } catch {
    dashboardLang = null;
  }
  const publicLang = usePublicLang();
  const lang = dashboardLang?.lang ?? publicLang.lang;
  const tx = dashboardLang?.tx ?? publicLang.t;
  const showToast = (message: string) => {
    try {
      window.dispatchEvent(new CustomEvent('busmo-toast', { detail: { message } }));
    } catch { /* ignore */ }
    console.log('[Receipt]', message);
  };
  const formatMoney = (amount: number) => {
    // Same symbol/position rules as formatCurrency, but digit grouping
    // follows the selected language.
    const formatted = new Intl.NumberFormat(lang, {
      maximumFractionDigits: 0,
    }).format(Math.round(Number(amount) || 0));
    const currency = receiptData.currency || '₦';
    if (currency.length <= 3 && !/^[A-Z]{2,3}$/.test(currency)) {
      return `${currency}${formatted}`;
    }
    const config = currencyMap[getCountryCode(currency)] || currencyMap['US'];
    return config.position === 'after'
      ? `${formatted} ${config.symbol}`
      : `${config.symbol}${formatted}`;
  };
  const formatQty = (qty: number) =>
    new Intl.NumberFormat(lang).format(Number(qty) || 0);
  // receiptData.date arrives as ISO, a locale date string, or a locale
  // date-time string depending on the caller; reformat parseable values
  // for the selected language and leave anything else as supplied.
  const formatReceiptDate = (raw: string) => {
    if (!raw) return raw;
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
    const parsed = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    const hasTime = !dateOnly && /\d{1,2}:\d{2}/.test(raw);
    return new Intl.DateTimeFormat(lang, {
      dateStyle: 'medium',
      ...(hasTime ? { timeStyle: 'short' as const } : {}),
    }).format(parsed);
  };
  // Logic values stay English; only the printed label translates.
  const paymentMethodLabel = (method?: string) => {
    switch ((method || 'cash').trim().toLowerCase().replace(/[\s-]+/g, '_')) {
      case 'cash': return tx('Cash');
      case 'transfer':
      case 'bank_transfer':
      case 'bank': return tx('Bank transfer');
      case 'pos': return tx('POS');
      case 'moniepoint_pos': return tx('Moniepoint POS');
      case 'credit': return tx('Credit');
      case 'card': return tx('Card');
      case 'split': return tx('Split payment');
      case 'mobile_money': return tx('Mobile money');
      default: {
        const pretty = (method || 'cash').replace(/_/g, ' ');
        return pretty.charAt(0).toUpperCase() + pretty.slice(1);
      }
    }
  };
  const receiptRef = useRef<HTMLDivElement>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  const theme = normalizeTheme(receiptData.theme);
  const logoSrc = receiptData.logoUrl || theme.logoUrl || '';
  const fontPx = FONT_SIZE_MAP[String(theme.fontSize)] || FONT_SIZE_MAP.medium;
  const initial = (receiptData.businessName || 'B').charAt(0).toUpperCase();
  const isInvoice = receiptType === 'invoice' || isWholesale;
  const showCustomer =
    theme.showCustomerDetails &&
    !!(receiptData.customerName || receiptData.customerPhone);

  const handlePrint = () => {
    setIsPrinting(true);
    setTimeout(() => {
      window.print();
      setIsPrinting(false);
    }, 120);
  };

  const safeFileSlug = (receiptData.saleNumber || 'receipt')
    .replace(/[^a-zA-Z0-9-_]/g, '-')
    .slice(0, 40);

  const captureReceiptPngBlob = async (): Promise<Blob | null> => {
    const el = receiptRef.current;
    if (!el) return null;
    const html2canvas = (await import('html2canvas')).default;
    const canvas = await html2canvas(el, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: theme.backgroundColor || '#ffffff',
      logging: false,
    });
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/png', 0.95);
    });
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  };

  const shareFileOrDownload = async (file: File, fallbackToast: string) => {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    try {
      if (nav && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
        await nav.share({
          files: [file],
          title: `${isInvoice ? tx('Invoice') : tx('Receipt')} ${receiptData.saleNumber}`,
        });
        return;
      }
    } catch (err: any) {
      // AbortError = user cancelled; don't fall through to download
      if (err?.name === 'AbortError') return;
    }
    downloadBlob(file, file.name);
    showToast(fallbackToast);
  };

  const handleDownloadPDF = async () => {
    setIsGeneratingPDF(true);
    try {
      const pngBlob = await captureReceiptPngBlob();
      if (!pngBlob) {
        showToast(tx('Could not capture receipt'));
        return;
      }
      const { PDFDocument } = await import('pdf-lib');
      const pdfDoc = await PDFDocument.create();
      const pngBytes = await pngBlob.arrayBuffer();
      const image = await pdfDoc.embedPng(pngBytes);
      const page = pdfDoc.addPage([image.width, image.height]);
      page.drawImage(image, {
        x: 0,
        y: 0,
        width: image.width,
        height: image.height,
      });
      const pdfBytes = await pdfDoc.save();
      // Copy into a fresh ArrayBuffer for Blob typing compatibility
      const ab = new ArrayBuffer(pdfBytes.byteLength);
      new Uint8Array(ab).set(pdfBytes);
      const pdfBlob = new Blob([ab], { type: 'application/pdf' });
      const file = new File([pdfBlob], `${safeFileSlug}.pdf`, {
        type: 'application/pdf',
      });
      await shareFileOrDownload(
        file,
        tx('PDF saved — open the file and share it on WhatsApp')
      );
    } catch (e) {
      console.error('[Receipt] PDF failed', e);
      showToast(tx('Could not create PDF'));
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  /** Share receipt as image (preferred for WhatsApp) */
  const handleShare = async () => {
    setIsSharing(true);
    try {
      const pngBlob = await captureReceiptPngBlob();
      if (!pngBlob) {
        showToast(tx('Could not capture receipt image'));
        return;
      }
      const file = new File([pngBlob], `${safeFileSlug}.png`, {
        type: 'image/png',
      });
      await shareFileOrDownload(
        file,
        tx('Image saved — open the file and share it on WhatsApp')
      );
    } catch (e) {
      console.error('[Receipt] image share failed', e);
      showToast(tx('Could not share receipt image'));
    } finally {
      setIsSharing(false);
    }
  };

  const handleSharePdf = async () => {
    await handleDownloadPDF();
  };

  const handleCopy = async () => {
    setIsSharing(true);
    try {
      const pngBlob = await captureReceiptPngBlob();
      if (!pngBlob) {
        showToast(tx('Could not capture receipt'));
        return;
      }
      // Prefer image on clipboard when supported
      const ClipboardItemCtor = (window as any).ClipboardItem;
      if (navigator.clipboard?.write && ClipboardItemCtor) {
        await navigator.clipboard.write([
          new ClipboardItemCtor({ 'image/png': pngBlob }),
        ]);
        showToast(tx('Receipt image copied'));
        return;
      }
      downloadBlob(pngBlob, `${safeFileSlug}.png`);
      showToast(tx('Receipt image downloaded'));
    } catch (e) {
      console.error('[Receipt] copy image failed', e);
      showToast(tx('Could not copy receipt image'));
    } finally {
      setIsSharing(false);
    }
  };

  const paperStyle: React.CSSProperties = {
    ['--rc-primary' as string]: theme.primaryColor,
    ['--rc-secondary' as string]: theme.secondaryColor,
    ['--rc-text' as string]: theme.textColor,
    ['--rc-bg' as string]: theme.backgroundColor,
    ['--rc-font' as string]: fontPx,
    backgroundColor: theme.backgroundColor,
    color: theme.textColor,
  };

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={isInvoice ? tx('Sale invoice') : tx('Sale receipt')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.modal}>
        <div className={styles.modalHeader}>
          <div className={styles.modalHeaderText}>
            <h2 className={styles.modalTitle}>
              {isInvoice ? tx('Invoice') : tx('Sale receipt')}
            </h2>
            <p className={styles.modalSubtitle}>{receiptData.saleNumber}</p>
          </div>
          <button
            type="button"
            className={styles.modalClose}
            onClick={onClose}
            aria-label={tx('Close receipt')}
          >
            <X size={18} />
          </button>
        </div>

        <div className={styles.modalBody}>
          <div
            ref={receiptRef}
            className={`${styles.receiptPreview} ${isInvoice ? styles.receiptInvoice : styles.receiptSupermarket}`}
            style={paperStyle}
          >
            <div className={styles.receiptInner}>
              <header className={styles.receiptHeader}>
                {theme.showLogo && (
                  <div className={styles.receiptLogo}>
                    {logoSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={logoSrc}
                        alt={receiptData.businessName}
                        className={styles.logoImage}
                      />
                    ) : (
                      <div
                        className={styles.logoFallback}
                        style={{ background: theme.primaryColor }}
                      >
                        {initial}
                      </div>
                    )}
                  </div>
                )}

                {theme.customHeader ? (
                  <div className={styles.receiptCustomHeader}>
                    {theme.customHeader}
                  </div>
                ) : null}

                <h3
                  className={styles.receiptTitle}
                  style={{ color: theme.primaryColor }}
                >
                  {receiptData.businessName || tx('Business')}
                </h3>

                {theme.showBusinessAddress && receiptData.businessAddress ? (
                  <p className={styles.receiptInfo}>
                    {receiptData.businessAddress}
                  </p>
                ) : null}
                {theme.showBusinessAddress && receiptData.businessPhone ? (
                  <p className={styles.receiptInfo}>
                    {receiptData.businessPhone}
                  </p>
                ) : null}
              </header>

              <div className={styles.receiptDocBadge} style={{ borderColor: theme.primaryColor, color: theme.primaryColor }}>
                {isInvoice ? tx('INVOICE') : tx('RECEIPT')}
              </div>

              <hr
                className={styles.receiptDivider}
                style={{ borderColor: theme.primaryColor }}
              />

              <div className={styles.receiptMeta}>
                <div className={styles.receiptMetaRow}>
                  <span className={styles.receiptMetaLabel}>
                    {isInvoice ? tx('Invoice #') : tx('Receipt #')}
                  </span>
                  <span className={styles.receiptMetaValue}>
                    {receiptData.saleNumber}
                  </span>
                </div>
                <div className={styles.receiptMetaRow}>
                  <span className={styles.receiptMetaLabel}>{tx('Date')}</span>
                  <span className={styles.receiptMetaValue}>
                    {formatReceiptDate(receiptData.date)}
                  </span>
                </div>
                {receiptData.sourceLocation ? (
                  <div className={styles.receiptMetaRow}>
                    <span className={styles.receiptMetaLabel}>{tx('Location')}</span>
                    <span className={styles.receiptMetaValue}>
                      {receiptData.sourceLocation}
                    </span>
                  </div>
                ) : null}
                {receiptData.soldBy ? (
                  <div className={styles.receiptMetaRow}>
                    <span className={styles.receiptMetaLabel}>{tx('Sold by')}</span>
                    <span className={styles.receiptMetaValue}>
                      {receiptData.soldBy}
                    </span>
                  </div>
                ) : null}
                {showCustomer && receiptData.customerName ? (
                  <div className={styles.receiptMetaRow}>
                    <span className={styles.receiptMetaLabel}>{tx('Customer')}</span>
                    <span className={styles.receiptMetaValue}>
                      {receiptData.customerName}
                    </span>
                  </div>
                ) : null}
                {showCustomer && receiptData.customerPhone ? (
                  <div className={styles.receiptMetaRow}>
                    <span className={styles.receiptMetaLabel}>{tx('Phone')}</span>
                    <span className={styles.receiptMetaValue}>
                      {receiptData.customerPhone}
                    </span>
                  </div>
                ) : null}
                {isWholesale || isInvoice ? (
                  <div className={styles.receiptMetaRow}>
                    <span className={styles.receiptMetaLabel}>{tx('Type')}</span>
                    <span className={styles.receiptMetaValue}>
                      {isInvoice ? tx('Invoice') : tx('Wholesale')}
                    </span>
                  </div>
                ) : null}
              </div>

              <hr
                className={styles.receiptDivider}
                style={{ borderColor: theme.primaryColor }}
              />

              <div className={styles.receiptItems}>
                <div className={styles.receiptItemHeader}>
                  <span>{tx('Item')}</span>
                  <span>{tx('Qty')}</span>
                  <span>{tx('Amount')}</span>
                </div>
                {receiptData.items.map((item, idx) => (
                  <React.Fragment key={`${item.name}-${idx}`}>
                    <div className={styles.receiptItem}>
                      <span className={styles.itemName}>{item.name}</span>
                      <span className={styles.itemQty}>×{formatQty(item.quantity)}</span>
                      <span className={styles.itemTotal}>
                        {formatMoney(item.total)}
                      </span>
                    </div>
                    <div className={styles.itemUnit}>
                      {tx('{amount} each', { amount: formatMoney(item.price) })}
                    </div>
                  </React.Fragment>
                ))}
              </div>

              <hr
                className={styles.receiptDivider}
                style={{ borderColor: theme.primaryColor }}
              />

              <div className={styles.receiptTotals}>
                <div className={styles.receiptTotal}>
                  <span>{tx('Subtotal')}</span>
                  <span>{formatMoney(receiptData.subtotal)}</span>
                </div>
                <div className={styles.receiptTotal}>
                  <span>{tx('Amount paid')}</span>
                  <span>{formatMoney(receiptData.amountPaid)}</span>
                </div>
                {receiptData.outstandingBalance > 0 ? (
                  <div
                    className={styles.receiptTotal}
                    style={{ color: theme.secondaryColor }}
                  >
                    <span>{tx('Outstanding')}</span>
                    <span>
                      {formatMoney(receiptData.outstandingBalance)}
                    </span>
                  </div>
                ) : null}
                <div className={styles.receiptTotal}>
                  <span>{tx('Payment')}</span>
                  <span>{paymentMethodLabel(receiptData.paymentMethod)}</span>
                </div>
              </div>

              <div
                className={styles.receiptGrand}
                style={{ borderColor: theme.primaryColor }}
              >
                <span>{tx('Total')}</span>
                <span style={{ color: theme.primaryColor }}>
                  {formatMoney(receiptData.subtotal)}
                </span>
              </div>

              <hr
                className={styles.receiptDivider}
                style={{ borderColor: theme.primaryColor }}
              />

              <footer
                className={styles.receiptFooter}
                style={{ color: theme.secondaryColor }}
              >
                {isInvoice ? (
                  <>
                    <div>
                      <strong style={{ color: theme.textColor }}>
                        {tx('Payment terms:')}
                      </strong>{' '}
                      {tx('due within 30 days')}
                    </div>
                    <div style={{ marginTop: 6 }}>
                      {tx('Thank you for your business!')}
                    </div>
                  </>
                ) : (
                  <div>
                    {theme.customFooter || tx('Thank you for your business!')}
                  </div>
                )}
                {theme.showBarcode ? (
                  <div className={styles.barcode} aria-hidden>
                    ||||| |||| ||||| |||| |||||
                  </div>
                ) : null}
                <div className={styles.saleCode}>{receiptData.saleNumber}</div>
              </footer>
            </div>
          </div>
        </div>

        <div className={styles.actionButtons}>
          <button
            type="button"
            className={`${styles.actionButton} ${styles.actionButtonPrimary}`}
            onClick={handlePrint}
            disabled={isPrinting}
          >
            <Printer size={18} />
            {isPrinting ? tx('Printing…') : tx('Print')}
          </button>
          <button
            type="button"
            className={`${styles.actionButton} ${styles.actionButtonShare}`}
            onClick={handleShare}
            disabled={isSharing}
            title={tx('Share as image on WhatsApp')}
          >
            <Share2 size={18} />
            {isSharing ? tx('Sharing…') : tx('WhatsApp image')}
          </button>
          <button
            type="button"
            className={styles.actionButton}
            onClick={handleSharePdf}
            disabled={isGeneratingPDF}
            title={tx('Share or download as PDF')}
          >
            <FileText size={18} />
            {isGeneratingPDF ? tx('PDF…') : tx('WhatsApp PDF')}
          </button>
          <button
            type="button"
            className={styles.actionButton}
            onClick={handleCopy}
            aria-label={tx('Copy receipt image')}
            title={tx('Copy receipt image')}
          >
            <Copy size={18} />
            {tx('Copy image')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ReceiptGenerator;
