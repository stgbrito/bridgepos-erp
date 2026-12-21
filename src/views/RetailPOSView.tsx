import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Banknote,
  Barcode,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  History,
  KeyRound,
  Landmark,
  Lock,
  Minus,
  Package,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Unlock,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  db,
  INITIAL_PROMO_CODES,
  INITIAL_STAFF_USERS,
  logAuditAction,
  type BrandId,
  type BrandProfile,
  type CatalogItem,
  type ClientProfile,
  type CorporateConfig,
  type InvoiceItem,
  type IssuedDocument,
  type NCFSequence,
  type PaymentMethod,
  type StaffUser,
} from '../db/db';
import {
  calculateInvoiceTotals,
  issueDocumentTransaction,
  roundCurrency,
} from '../services/fiscalService';
import {
  InvoicePrintModal,
  type PrintableDocumentData,
} from '../components/InvoicePrintModal';
import { TouchNumpad } from '../components/TouchNumpad';
import { CashShiftModal } from '../components/CashShiftModal';
import {
  ProductOptionsModal,
  type ProductOptionConfirmPayload,
} from '../components/ProductOptionsModal';

function getRetailCartStorageKey(brandId: BrandId): string {
  return `bridgepos_retail_cart_${brandId}`;
}

function loadSavedRetailCart(brandId: BrandId): InvoiceItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getRetailCartStorageKey(brandId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getSkuCategoryAccent(category: string): {
  barClass: string;
  dotClass: string;
  activeClass: string;
} {
  if (category === 'ALL') {
    return {
      barClass: 'bg-slate-200',
      dotClass: 'bg-slate-200',
      activeClass: 'border-white/70 bg-white/[0.12] text-white',
    };
  }
  const c = category.toLowerCase();
  if (c.includes('smart') || c.includes('software')) {
    return {
      barClass: 'bg-teal-500',
      dotClass: 'bg-teal-400',
      activeClass: 'border-teal-400 bg-teal-500/15 text-white',
    };
  }
  if (c.includes('red') || c.includes('clima')) {
    return {
      barClass: 'bg-sky-500',
      dotClass: 'bg-sky-400',
      activeClass: 'border-sky-400 bg-sky-500/15 text-white',
    };
  }
  if (c.includes('segur') || c.includes('electr') || c.includes('parrilla')) {
    return {
      barClass: 'bg-amber-500',
      dotClass: 'bg-amber-400',
      activeClass: 'border-amber-400 bg-amber-500/15 text-white',
    };
  }
  if (c.includes('mant') || c.includes('fuerte')) {
    return {
      barClass: 'bg-orange-500',
      dotClass: 'bg-orange-400',
      activeClass: 'border-orange-400 bg-orange-500/15 text-white',
    };
  }
  if (c.includes('repuest') || c.includes('postre')) {
    return {
      barClass: 'bg-rose-500',
      dotClass: 'bg-rose-400',
      activeClass: 'border-rose-400 bg-rose-500/15 text-white',
    };
  }
  return {
    barClass: 'bg-emerald-500',
    dotClass: 'bg-emerald-400',
    activeClass: 'border-emerald-400 bg-emerald-500/15 text-white',
  };
}

interface RetailPOSViewProps {
  activeBrand: BrandProfile;
  corporate: CorporateConfig;
  ncfSequences: NCFSequence[];
  catalogItems: CatalogItem[];
  clients: ClientProfile[];
}

export const RetailPOSView: React.FC<RetailPOSViewProps> = ({
  activeBrand,
  corporate,
  ncfSequences,
  catalogItems,
  clients,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [cart, setCart] = useState<InvoiceItem[]>(() =>
    loadSavedRetailCart(activeBrand.id)
  );
  const loadedBrandRef = useRef<BrandId>(activeBrand.id);

  // Recargar carrito persistido cuando el operador cambia de unidad de negocio
  useEffect(() => {
    if (loadedBrandRef.current !== activeBrand.id) {
      loadedBrandRef.current = activeBrand.id;
      setCart(loadSavedRetailCart(activeBrand.id));
      setExpandedCartItemId(null);
    }
  }, [activeBrand.id]);

  // Persistir carrito de Retail POS por marca en localStorage
  useEffect(() => {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(
        getRetailCartStorageKey(activeBrand.id),
        JSON.stringify(cart)
      );
    } catch {
      // Ignorar errores de cuota de almacenamiento
    }
  }, [cart, activeBrand.id]);

  const [expandedCartItemId, setExpandedCartItemId] = useState<string | null>(
    null
  );
  const [allowPriceOverride, setAllowPriceOverride] = useState<boolean>(false);
  const [supervisorPinModalOpen, setSupervisorPinModalOpen] =
    useState<boolean>(false);
  const [supervisorPinInput, setSupervisorPinInput] = useState<string>('');
  const [supervisorPinError, setSupervisorPinError] = useState<string | null>(
    null
  );
  const [cashCheckoutModalOpen, setCashCheckoutModalOpen] =
    useState<boolean>(false);
  const [leftPaneTab, setLeftPaneTab] = useState<'PRODUCTS' | 'SALES'>(
    'PRODUCTS'
  );
  const [showDiscountBar, setShowDiscountBar] = useState<boolean>(false);

  // Descuento y Código Promocional en POS
  const [promoCodeInput, setPromoCodeInput] = useState<string>('');
  const [appliedPromoCode, setAppliedPromoCode] = useState<string>('');
  const [globalDiscountType, setGlobalDiscountType] = useState<
    'PERCENT' | 'FIXED'
  >('PERCENT');
  const [globalDiscountVal, setGlobalDiscountVal] = useState<number>(0);

  const promoCodes =
    useLiveQuery(() => db.promoCodes.toArray(), []) ?? INITIAL_PROMO_CODES;

  // Datos de cobro y modo fiscal
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('Consumidor Final');
  const [customerRnc, setCustomerRnc] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('EFECTIVO');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [isFiscal, setIsFiscal] = useState<boolean>(false);
  const [ncfType, setNcfType] = useState<'B01' | 'B02'>('B02');

  // Modal de Creación Rápida de Cliente
  const [newClientModalOpen, setNewClientModalOpen] = useState<boolean>(false);
  const [newClientName, setNewClientName] = useState<string>('');
  const [newClientRnc, setNewClientRnc] = useState<string>('');
  const [newClientPhone, setNewClientPhone] = useState<string>('');
  const [newClientPrefNcf, setNewClientPrefNcf] = useState<'B01' | 'B02'>(
    'B01'
  );

  const [toast, setToast] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [configuringProduct, setConfiguringProduct] =
    useState<CatalogItem | null>(null);
  const [printData, setPrintData] = useState<PrintableDocumentData | null>(
    null
  );

  // Drawer Móvil del Carrito y Modal de Corte de Caja (X / Z)
  const [mobileCartDrawerOpen, setMobileCartDrawerOpen] =
    useState<boolean>(false);
  const [cashShiftModalOpen, setCashShiftModalOpen] = useState<boolean>(false);

  const staffUsers =
    useLiveQuery(() => db.staffUsers.toArray(), []) ?? INITIAL_STAFF_USERS;

  const [activeUserId, setActiveUserId] = useState<string>(() =>
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('bridgepos_active_user_id') || 'user-admin'
      : 'user-admin'
  );

  useEffect(() => {
    const syncUser = () => {
      if (typeof localStorage !== 'undefined') {
        const nextId =
          localStorage.getItem('bridgepos_active_user_id') || 'user-admin';
        setActiveUserId(nextId);
        const found = staffUsers.find((u) => u.id === nextId);
        if (found && found.role !== 'ADMIN') {
          setAllowPriceOverride(false);
        }
      }
    };
    window.addEventListener('bridgepos-user-changed', syncUser);
    return () => window.removeEventListener('bridgepos-user-changed', syncUser);
  }, [staffUsers]);

  const currentUser: StaffUser =
    staffUsers.find((u) => u.id === activeUserId && u.active) ||
    staffUsers.find((u) => u.active) ||
    INITIAL_STAFF_USERS[0];

  const handleRequestTogglePriceOverride = () => {
    if (allowPriceOverride) {
      setAllowPriceOverride(false);
      showToast('Precios bloqueados a tarifa oficial de catálogo.');
      return;
    }

    if (currentUser.role === 'ADMIN') {
      setAllowPriceOverride(true);
      void logAuditAction({
        user: currentUser,
        brandId: activeBrand.id,
        action: 'PRECIO_LIBRE_POS',
        details: `Modo Supervisor: Precio Libre activado por ${currentUser.name} (${currentUser.role})`,
      });
      showToast('Modo Supervisor: Edición de precio/descuento habilitada.');
      return;
    }

    setSupervisorPinInput('');
    setSupervisorPinError(null);
    setSupervisorPinModalOpen(true);
  };

  const validateSupervisorPin = (candidatePin: string) => {
    const cleanPin = candidatePin.trim();
    if (!cleanPin) return false;
    const adminMatch = staffUsers.find(
      (u) => u.active && u.role === 'ADMIN' && u.pin.trim() === cleanPin
    );
    if (adminMatch) {
      setAllowPriceOverride(true);
      setSupervisorPinModalOpen(false);
      setSupervisorPinInput('');
      setSupervisorPinError(null);
      void logAuditAction({
        user: adminMatch,
        brandId: activeBrand.id,
        action: 'AUTORIZAR_PRECIO_LIBRE_PIN',
        details: `Supervisor ${adminMatch.name} autorizó Precio Libre en terminal operada por ${currentUser.name}`,
      });
      showToast(
        `Autorizado por ${adminMatch.name} (ADMIN): Precio Libre habilitado.`
      );
      return true;
    }
    return false;
  };

  const handleSupervisorPinDigit = (digit: string) => {
    setSupervisorPinError(null);
    const nextPin = (supervisorPinInput + digit).slice(0, 6);
    setSupervisorPinInput(nextPin);
    if (validateSupervisorPin(nextPin)) {
      return;
    }
    if (nextPin.length >= 4) {
      const anyLongerAdminPin = staffUsers.some(
        (u) => u.active && u.role === 'ADMIN' && u.pin.length > nextPin.length
      );
      if (!anyLongerAdminPin) {
        setSupervisorPinError('PIN de Supervisor (ADMIN) incorrecto.');
        setTimeout(() => setSupervisorPinInput(''), 350);
      }
    }
  };

  // Documentos emitidos para esta marca (para validación de doble anulación B04)
  const brandDocuments =
    useLiveQuery(
      () => db.documents.where('brandId').equals(activeBrand.id).toArray(),
      [activeBrand.id]
    ) ?? [];

  // Historial reciente de ventas del POS en tiempo real
  const recentSales =
    useLiveQuery(
      () =>
        db.documents
          .where('brandId')
          .equals(activeBrand.id)
          .reverse()
          .limit(8)
          .toArray(),
      [activeBrand.id]
    ) ?? [];

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  // Productos de la unidad de negocio activa
  const brandProducts = catalogItems.filter(
    (item) => item.brandId === activeBrand.id && item.active
  );

  const categories = [
    'ALL',
    ...Array.from(new Set(brandProducts.map((p) => p.category))),
  ];

  const filteredProducts = brandProducts.filter((item) => {
    const matchesCat =
      selectedCategory === 'ALL' || item.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.code.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  // Cantidad en carrito por SKU para badge en tiles
  const cartQtyByCode = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      if (!item.code) continue;
      map.set(item.code, (map.get(item.code) || 0) + item.quantity);
    }
    return map;
  }, [cart]);

  // Agregar ítem al carrito con control de stock y pop-up de opciones configurables
  const handleAddToCart = (
    product: CatalogItem,
    config?: ProductOptionConfirmPayload
  ) => {
    if (!config && product.optionGroups && product.optionGroups.length > 0) {
      setConfiguringProduct(product);
      return;
    }

    const qtyToAdd = Math.max(1, config?.quantity ?? 1);
    const currentQtyInCart = cart
      .filter((c) => c.code === product.code)
      .reduce((acc, c) => acc + c.quantity, 0);

    if (
      !product.isService &&
      typeof product.stock === 'number' &&
      currentQtyInCart + qtyToAdd > product.stock
    ) {
      showToast(
        `Stock insuficiente para ${product.name} (${product.stock} ${product.unit} disp.)`
      );
      return;
    }

    const optionLabels = (config?.selectedOptions || []).map(
      (o) => o.choiceLabel
    );
    const combinedNotes = [
      ...optionLabels,
      config?.extraNote?.trim() || '',
    ]
      .filter(Boolean)
      .join(' · ');

    const stamp = Date.now();
    const extras = (config?.paidExtras || []).map((ex, idx) => ({
      id: `opt-${stamp}-${idx}`,
      name: ex.name,
      price: ex.price,
    }));

    const buildSignature = (
      itemExtras: InvoiceItem['extras'],
      itemNotes: string | undefined
    ) => {
      const exSig = (itemExtras || [])
        .map((e) => `${e.name}:${e.price}`)
        .sort()
        .join('|');
      return `${(itemNotes || '').trim()}::${exSig}`;
    };

    const incomingSig = buildSignature(extras, combinedNotes);
    const existing = cart.find(
      (c) =>
        c.code === product.code &&
        buildSignature(c.extras, c.notes) === incomingSig
    );

    if (existing) {
      setCart((prev) =>
        prev.map((c) =>
          c.id === existing.id ? { ...c, quantity: c.quantity + qtyToAdd } : c
        )
      );
    } else {
      setCart((prev) => [
        ...prev,
        {
          id: `${product.code}-${stamp}`,
          code: product.code,
          description: product.name,
          quantity: qtyToAdd,
          unit: product.unit || 'UND',
          unitPrice: product.price,
          discount: 0,
          notes: combinedNotes,
          extras,
          selectedOptions: config?.selectedOptions,
        },
      ]);
    }
  };

  // Escaneo rápido por código de barras al presionar Enter
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      e.preventDefault();
      const q = searchQuery.trim().toLowerCase();
      const exactMatch =
        brandProducts.find((p) => p.code.toLowerCase() === q) ||
        filteredProducts[0];
      if (exactMatch) {
        handleAddToCart(exactMatch);
        setSearchQuery('');
      }
    }
  };

  const handleUpdateQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== id) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;

          const catalogMatch = brandProducts.find((p) => p.code === item.code);
          if (
            catalogMatch &&
            !catalogMatch.isService &&
            typeof catalogMatch.stock === 'number' &&
            nextQty > catalogMatch.stock
          ) {
            showToast(
              `Máximo disponible en stock: ${catalogMatch.stock} ${catalogMatch.unit}`
            );
            return item;
          }

          return { ...item, quantity: nextQty };
        })
        .filter((x): x is InvoiceItem => x !== null)
    );
  };

  const handleUpdateItemField = (
    id: string,
    field: 'unitPrice' | 'discount' | 'notes',
    value: number | string
  ) => {
    setCart((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveItem = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSelectClient = (clientIdStr: string) => {
    setSelectedClientId(clientIdStr);
    if (!clientIdStr) {
      setCustomerName('Consumidor Final');
      setCustomerRnc('');
      setCustomerPhone('');
      return;
    }
    const found = clients.find((c) => String(c.id) === clientIdStr);
    if (found) {
      setCustomerName(found.name);
      setCustomerRnc(found.rncOrCedula);
      setCustomerPhone(found.phone);
      setNcfType(found.preferredNcfType);
    }
  };

  // Crear cliente rápido desde el POS
  const handleQuickCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientName.trim()) return;

    const id = await db.clients.add({
      name: newClientName.trim(),
      rncOrCedula: newClientRnc.trim(),
      phone: newClientPhone.trim(),
      preferredNcfType: newClientPrefNcf,
      createdAt: new Date().toISOString(),
    });

    setSelectedClientId(String(id));
    setCustomerName(newClientName.trim());
    setCustomerRnc(newClientRnc.trim());
    setCustomerPhone(newClientPhone.trim());
    setNcfType(newClientPrefNcf);
    setNewClientModalOpen(false);
    setNewClientName('');
    setNewClientRnc('');
    setNewClientPhone('');
    showToast('Cliente creado y seleccionado.');
  };

  const rawCartGross = cart.reduce(
    (acc, item) => acc + roundCurrency(item.quantity * item.unitPrice),
    0
  );

  const computedGlobalDiscount = (() => {
    if (globalDiscountVal <= 0) return 0;
    if (globalDiscountType === 'PERCENT') {
      return roundCurrency(
        rawCartGross * (Math.min(100, globalDiscountVal) / 100)
      );
    }
    return Math.min(rawCartGross, roundCurrency(globalDiscountVal));
  })();

  const handleApplyPromoCode = () => {
    const clean = promoCodeInput.trim().toUpperCase();
    if (!clean) return;
    const found = promoCodes.find(
      (p) => p.code.toUpperCase() === clean && p.active
    );
    if (!found) {
      showToast(`Código promocional "${clean}" inválido o inactivo.`);
      return;
    }
    setGlobalDiscountType(found.type);
    setGlobalDiscountVal(found.value);
    setAppliedPromoCode(found.code);
    showToast(`Código ${found.code} aplicado (${found.description}).`);
  };

  const totals = calculateInvoiceTotals(cart, {
    isFiscal,
    includeLegalTip: false,
    depositPercentage: 100,
    globalDiscount: computedGlobalDiscount,
  });

  const cashReceivedNum = Number(cashTendered) || 0;
  const changeDue =
    paymentMethod === 'EFECTIVO' && cashReceivedNum > totals.totalAmount
      ? roundCurrency(cashReceivedNum - totals.totalAmount)
      : 0;

  // Procesar Venta POS y descontar stock
  const handleCompleteSale = async () => {
    setCheckoutError(null);
    if (cart.length === 0) {
      const msg = 'Agregue al menos un artículo al carrito.';
      setCheckoutError(msg);
      showToast(msg);
      return;
    }

    // Validación Fiscal DGII obligatoria para todo comprobante NCF (B01 / B02)
    if (isFiscal) {
      const cleanDigits = customerRnc.replace(/\D/g, '');
      if (cleanDigits.length !== 9 && cleanDigits.length !== 11) {
        const msg =
          'Para emitir Comprobante Fiscal (NCF) debe ingresar un RNC (9 dígitos) o Cédula (11 dígitos) válido.';
        setCheckoutError(msg);
        showToast(msg);
        return;
      }
    }

    try {
      const emittedDoc = await issueDocumentTransaction({
        brandId: activeBrand.id,
        moduleUsed: 'RETAIL_MODULE',
        isFiscal,
        ncfType: isFiscal ? ncfType : undefined,
        internalDocTitle: 'RECIBO_DE_PAGO',
        customerName: customerName.trim() || 'Consumidor Final',
        customerRncOrCedula: isFiscal ? customerRnc.trim() : undefined,
        customerPhone: customerPhone.trim() || undefined,
        paymentMethod,
        items: cart,
        includeLegalTip: false,
        depositPercentage: 100,
        globalDiscount: computedGlobalDiscount,
      });

      await logAuditAction({
        brandId: activeBrand.id,
        action: 'VENTA_POS',
        details: `Comprobante ${emittedDoc.documentCode} • Total RD$ ${emittedDoc.totalAmount}${
          emittedDoc.discountTotal > 0
            ? ` (Desc: RD$ ${emittedDoc.discountTotal}${
                appliedPromoCode ? ` [${appliedPromoCode}]` : ''
              })`
            : ''
        }`,
      });

      // Descontar stock en tiempo real para productos físicos
      for (const line of cart) {
        if (!line.code) continue;
        const prod = brandProducts.find((p) => p.code === line.code);
        if (
          prod &&
          prod.id &&
          !prod.isService &&
          typeof prod.stock === 'number'
        ) {
          await db.catalogItems.update(prod.id, {
            stock: Math.max(0, prod.stock - line.quantity),
          });
        }
      }

      const seqUsed = isFiscal
        ? ncfSequences.find((s) => s.type === ncfType)
        : undefined;

      setPrintData({
        isFiscal: emittedDoc.isFiscal,
        brand: activeBrand,
        corporate,
        ncfSequence: seqUsed,
        documentCode: emittedDoc.documentCode,
        internalDocTitle: 'RECIBO_DE_PAGO',
        authorizationNo: emittedDoc.authorizationNo,
        expirationDate: emittedDoc.expirationDate,
        clientName: emittedDoc.customerName,
        clientRncOrCedula: emittedDoc.customerRncOrCedula,
        clientPhone: customerPhone,
        createdAt: emittedDoc.createdAt,
        items: emittedDoc.items,
        subtotal: emittedDoc.subtotal,
        discountTotal: emittedDoc.discountTotal,
        promoCodeApplied: appliedPromoCode || undefined,
        itbisAmount: emittedDoc.itbisAmount,
        totalAmount: emittedDoc.totalAmount,
        amountPaid: emittedDoc.amountPaid,
        balanceDue: 0,
        payments: [
          {
            id: `pos-${Date.now()}`,
            date: emittedDoc.createdAt,
            amount: emittedDoc.totalAmount,
            method: paymentMethod,
            note: 'Cobro en Punto de Venta',
            receiptCode: emittedDoc.documentCode,
          },
        ],
      });

      setCart([]);
      setCashTendered('');
      setExpandedCartItemId(null);
      setPromoCodeInput('');
      setAppliedPromoCode('');
      setGlobalDiscountVal(0);
      setShowDiscountBar(false);
      setCashCheckoutModalOpen(false);
      setMobileCartDrawerOpen(false);
      showToast(`Venta completada: ${emittedDoc.documentCode}`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Error al procesar el cobro.';
      showToast(msg);
    }
  };

  // Verificar si un documento ya fue anulado por una Nota de Crédito B04
  const isSaleAlreadyCancelled = (doc: IssuedDocument): boolean => {
    if (doc.status === 'CANCELLED' || Boolean(doc.cancelledByNcf)) {
      return true;
    }
    const targetRef = doc.ncfNumber || doc.documentCode;
    return brandDocuments.some(
      (d) =>
        (d.ncfType === 'B04' || Boolean(d.modifiedNcf)) &&
        (d.modifiedNcf === targetRef || d.modifiedNcf === doc.documentCode)
    );
  };

  // Emitir Nota de Crédito B04 (Anular/Devolver venta y restaurar stock)
  const handleIssueCreditNoteB04 = async (originalDoc: IssuedDocument) => {
    if (isSaleAlreadyCancelled(originalDoc)) {
      showToast(
        `El comprobante ${originalDoc.documentCode} ya fue anulado previamente con una Nota de Crédito B04.`
      );
      return;
    }

    try {
      const emittedB04 = await issueDocumentTransaction({
        brandId: activeBrand.id,
        moduleUsed: 'RETAIL_MODULE',
        isFiscal: originalDoc.isFiscal,
        ncfType: originalDoc.isFiscal ? 'B04' : undefined,
        modifiedNcf: originalDoc.isFiscal
          ? originalDoc.ncfNumber || originalDoc.documentCode
          : originalDoc.documentCode,
        internalDocTitle: 'RECIBO_DE_PAGO',
        customerName: originalDoc.customerName,
        customerRncOrCedula: originalDoc.customerRncOrCedula,
        customerPhone: originalDoc.customerPhone,
        paymentMethod: originalDoc.paymentMethod || 'EFECTIVO',
        items: originalDoc.items,
        includeLegalTip: false,
        depositPercentage: 100,
      });

      if (originalDoc.id) {
        await db.documents.update(originalDoc.id, {
          status: 'CANCELLED',
          cancelledByNcf: emittedB04.documentCode,
        });
      }

      await logAuditAction({
        user: currentUser,
        brandId: activeBrand.id,
        action: 'NOTA_CREDITO_B04',
        details: `Nota de Crédito ${emittedB04.documentCode} anulando comprobante ${originalDoc.documentCode} (RD$ ${originalDoc.totalAmount})`,
      });

      for (const line of originalDoc.items) {
        if (!line.code) continue;
        const prod = brandProducts.find((p) => p.code === line.code);
        if (
          prod &&
          prod.id &&
          !prod.isService &&
          typeof prod.stock === 'number'
        ) {
          await db.catalogItems.update(prod.id, {
            stock: prod.stock + line.quantity,
          });
        }
      }

      const seqB04 = ncfSequences.find((s) => s.type === 'B04');

      setPrintData({
        isFiscal: emittedB04.isFiscal,
        brand: activeBrand,
        corporate,
        ncfSequence: seqB04,
        documentCode: emittedB04.documentCode,
        modifiedNcf: emittedB04.modifiedNcf,
        customTitle: originalDoc.isFiscal
          ? 'NOTA DE CRÉDITO FISCAL (B04)'
          : 'NOTA DE DEVOLUCIÓN INTERNA',
        authorizationNo: emittedB04.authorizationNo,
        expirationDate: emittedB04.expirationDate,
        clientName: emittedB04.customerName,
        clientRncOrCedula: emittedB04.customerRncOrCedula,
        clientPhone: emittedB04.customerPhone,
        createdAt: emittedB04.createdAt,
        items: emittedB04.items,
        subtotal: emittedB04.subtotal,
        itbisAmount: emittedB04.itbisAmount,
        totalAmount: emittedB04.totalAmount,
        amountPaid: emittedB04.totalAmount,
        balanceDue: 0,
        notes: `Devolución / Anulación sobre comprobante ${
          originalDoc.ncfNumber || originalDoc.documentCode
        }. Stock restaurado.`,
      });

      showToast(
        `Nota de Crédito ${emittedB04.documentCode} emitida y stock restaurado.`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error al emitir Nota de Crédito B04.';
      showToast(msg);
    }
  };

  const handleReprintSale = (doc: IssuedDocument) => {
    const seq = doc.ncfType
      ? ncfSequences.find((s) => s.type === doc.ncfType)
      : undefined;

    setPrintData({
      isFiscal: doc.isFiscal,
      brand: activeBrand,
      corporate,
      ncfSequence: seq,
      documentCode: doc.documentCode,
      modifiedNcf: doc.modifiedNcf,
      authorizationNo: doc.authorizationNo,
      expirationDate: doc.expirationDate,
      clientName: doc.customerName,
      clientRncOrCedula: doc.customerRncOrCedula,
      clientPhone: doc.customerPhone,
      createdAt: doc.createdAt,
      items: doc.items,
      subtotal: doc.subtotal,
      itbisAmount: doc.itbisAmount,
      legalTipAmount: doc.legalTipAmount,
      totalAmount: doc.totalAmount,
      amountPaid: doc.amountPaid,
      balanceDue: doc.balanceDue,
    });
  };

  const cartUnitCount = cart.reduce((a, b) => a + b.quantity, 0);

  return (
    <div className="lg:h-full lg:min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_420px] xl:grid-cols-[1fr_450px] lg:overflow-hidden">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 border border-white/15 text-white text-xs font-medium shadow-2xl">
          <Check className="w-4 h-4 text-teal-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* ==========================================
          COLUMNA IZQUIERDA: TERMINAL OSCURA SKU (#0E1420)
          ========================================== */}
      <div className="sales bg-[#0E1420] text-slate-100 flex flex-col lg:h-full lg:min-h-0 overflow-hidden">
        {/* Top Bar: Escáner Barcode-First + Toggle Catálogo / Turno B04 + Corte X/Z */}
        <div className="shrink-0 p-3 sm:px-4 bg-[#111827]/90 border-b border-white/[0.08] space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Barcode className="w-4 h-4 text-teal-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (leftPaneTab !== 'PRODUCTS') setLeftPaneTab('PRODUCTS');
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="Escanear código de barras o buscar SKU (Enter)..."
                className="w-full min-h-[48px] pl-10 pr-10 py-2 rounded-xl bg-[#0B0F17] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-400"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                  title="Limpiar búsqueda"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <Search className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              )}
            </div>

            <div className="flex items-center gap-1 bg-[#0B0F17] p-1 rounded-xl border border-white/[0.08] shrink-0">
              <button
                type="button"
                onClick={() => setLeftPaneTab('PRODUCTS')}
                className={`min-h-[44px] px-3.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  leftPaneTab === 'PRODUCTS'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Catálogo ({filteredProducts.length})
              </button>
              <button
                type="button"
                onClick={() => setLeftPaneTab('SALES')}
                className={`min-h-[44px] px-3.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  leftPaneTab === 'SALES'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5 text-teal-500" />
                <span>Turno / B04 ({recentSales.length})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCashShiftModalOpen(true)}
              className="min-h-[48px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-white text-xs font-bold shrink-0 transition-colors cursor-pointer"
            >
              <Calculator className="w-4 h-4 text-teal-400" />
              <span>Corte X/Z</span>
            </button>
          </div>

          {leftPaneTab === 'PRODUCTS' && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {categories.map((cat) => {
                const accent = getSkuCategoryAccent(cat);
                const isActive = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
                      isActive
                        ? accent.activeClass
                        : 'border-white/[0.08] bg-[#161E2E] text-slate-300 hover:text-white hover:bg-[#1E293D]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${accent.dotClass}`}
                    />
                    <span>{cat === 'ALL' ? 'Todos' : cat}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Área Scrollable: Grid SKU o Historial/B04 */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">
          {leftPaneTab === 'PRODUCTS' ? (
            <div className="sales-products grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 content-start pb-20 lg:pb-4">
              {filteredProducts.map((product) => {
                const outOfStock =
                  !product.isService &&
                  typeof product.stock === 'number' &&
                  product.stock <= 0;
                const accent = getSkuCategoryAccent(product.category);
                const qtyInCart = cartQtyByCode.get(product.code) || 0;

                return (
                  <button
                    key={product.id || product.code}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => handleAddToCart(product)}
                    className={`relative min-h-[124px] p-3.5 pt-4 rounded-2xl border text-left flex flex-col justify-between gap-2.5 overflow-hidden transition-all shadow-sm ${
                      outOfStock
                        ? 'bg-[#131926] border-white/[0.05] opacity-45 cursor-not-allowed'
                        : 'bg-[#182235] hover:bg-[#1F2C43] border-white/[0.08] hover:border-white/25 active:scale-[0.97] cursor-pointer'
                    }`}
                  >
                    <span
                      className={`absolute top-0 inset-x-0 h-1 ${accent.barClass}`}
                    />

                    {qtyInCart > 0 && (
                      <span className="absolute top-2.5 right-2.5 min-w-[24px] h-6 px-1.5 rounded-full bg-teal-400 text-slate-950 font-mono text-xs font-extrabold flex items-center justify-center shadow-sm tabular-nums">
                        {qtyInCart}
                      </span>
                    )}

                    <div className="space-y-1.5 w-full pr-6">
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white/[0.07] text-slate-300 border border-white/10">
                          {product.code}
                        </span>

                        {!product.isService &&
                        typeof product.stock === 'number' ? (
                          <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                              product.stock <= 0
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                                : product.stock <= 3
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                            }`}
                          >
                            {product.stock <= 0
                              ? 'Agotado'
                              : `Stock: ${product.stock}`}
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/30">
                            Servicio
                          </span>
                        )}
                      </div>

                      <h4 className="text-[13px] font-bold text-white leading-snug pt-0.5">
                        {product.name}
                      </h4>
                    </div>

                    <div className="pt-2 border-t border-white/[0.07] w-full flex items-center justify-between gap-1">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-400 truncate">
                          {product.category}
                        </span>
                        {product.optionGroups &&
                          product.optionGroups.length > 0 && (
                            <span className="bg-teal-500/15 text-teal-300 border border-teal-400/30 text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0">
                              Opciones
                            </span>
                          )}
                      </div>
                      <span className="text-sm font-mono font-extrabold text-white shrink-0 tabular-nums">
                        RD${' '}
                        {product.price.toLocaleString('es-DO', {
                          minimumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            /* HISTORIAL DE VENTAS DEL TURNO + NOTA DE CRÉDITO B04 */
            <div className="rounded-2xl border border-white/[0.09] bg-[#141C2C] p-4 sm:p-5 space-y-3 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                  <History className="w-4 h-4 text-teal-400" />
                  <span>Ventas Recientes del Turno ({recentSales.length})</span>
                </h4>
                <span className="text-[11px] text-slate-400">
                  Reimpresión y Devoluciones B04
                </span>
              </div>

              {recentSales.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  Aún no se han emitido ventas en este turno.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.07] text-xs">
                  {recentSales.map((sale) => {
                    const isCreditNote =
                      sale.ncfType === 'B04' || Boolean(sale.modifiedNcf);
                    const isCancelled =
                      !isCreditNote && isSaleAlreadyCancelled(sale);
                    return (
                      <div
                        key={sale.id}
                        className={`py-3 flex flex-wrap items-center justify-between gap-2 ${
                          isCancelled ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`font-mono font-bold px-2.5 py-1 rounded-lg text-[11px] border ${
                              isCreditNote
                                ? 'bg-rose-500/15 text-rose-300 border-rose-400/30'
                                : isCancelled
                                  ? 'bg-white/[0.05] text-slate-400 line-through border-white/10'
                                  : sale.isFiscal
                                    ? 'bg-teal-500/15 text-teal-300 border-teal-400/30'
                                    : 'bg-white/[0.07] text-slate-200 border-white/10'
                            }`}
                          >
                            {sale.documentCode}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="font-semibold text-white truncate">
                                {sale.customerName}
                              </p>
                              {isCancelled && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-400/30 font-mono text-[10px] font-extrabold uppercase shrink-0">
                                  ANULADA
                                  {sale.cancelledByNcf
                                    ? ` (${sale.cancelledByNcf})`
                                    : ''}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-mono text-slate-400">
                              {new Date(sale.createdAt).toLocaleTimeString(
                                'es-DO',
                                {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                }
                              )}
                              {sale.modifiedNcf
                                ? ` • Ref: ${sale.modifiedNcf}`
                                : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono font-extrabold tabular-nums ${
                              isCancelled
                                ? 'text-slate-500 line-through'
                                : 'text-white'
                            }`}
                          >
                            RD${' '}
                            {sale.totalAmount.toLocaleString('es-DO', {
                              minimumFractionDigits: 2,
                            })}
                          </span>

                          <button
                            type="button"
                            onClick={() => handleReprintSale(sale)}
                            className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 transition-colors cursor-pointer"
                            title="Reimprimir / Enviar por WhatsApp"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          {!isCreditNote && (
                            <button
                              type="button"
                              disabled={isCancelled}
                              onClick={() => handleIssueCreditNoteB04(sale)}
                              className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl border text-[11px] font-bold transition-all ${
                                isCancelled
                                  ? 'border-white/10 bg-white/[0.04] text-slate-500 cursor-not-allowed'
                                  : 'border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 cursor-pointer'
                              }`}
                              title={
                                isCancelled
                                  ? 'Esta venta ya fue anulada con una Nota de Crédito B04'
                                  : 'Emitir Nota de Crédito B04 y restaurar stock'
                              }
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{isCancelled ? 'Anulada' : 'B04'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ==========================================
          COLUMNA DERECHA: CINTA DE CAJA EN PAPEL BLANCO (PAPER-WHITE REGISTER TAPE)
          ========================================== */}
      <div
        className={`${
          mobileCartDrawerOpen
            ? 'fixed inset-0 z-50 bg-white flex flex-col overflow-hidden text-slate-900'
            : 'hidden lg:flex lg:h-full lg:min-h-0 bg-white text-slate-900 border-l border-slate-200 flex-col overflow-hidden'
        }`}
      >
        {/* CABECERA DEL TICKET */}
        <div className="shrink-0 px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-white">
          <div className="flex items-center gap-2 min-w-0">
            <ShoppingBag className="w-4 h-4 text-slate-900 shrink-0" />
            <h3 className="text-sm font-extrabold text-slate-900 truncate tabular-nums">
              Ticket de Venta ({cartUnitCount})
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleRequestTogglePriceOverride}
              title="Autorizar cambio de precio / descuento manual (Requiere rol Supervisor ADMIN o PIN)"
              className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                allowPriceOverride
                  ? 'bg-amber-50 border-amber-300 text-amber-900 shadow-xs'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {allowPriceOverride ? (
                <>
                  <Unlock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Precio Libre</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Precio Fijo</span>
                </>
              )}
            </button>

            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="min-h-[44px] px-3 rounded-xl text-xs text-rose-600 hover:bg-rose-50 font-bold transition-colors cursor-pointer"
              >
                Vaciar
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileCartDrawerOpen(false)}
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-100 text-slate-700"
              title="Cerrar carrito móvil"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BARRA COMPACTA CLIENTE, FISCAL Y DESCUENTOS */}
        <div className="shrink-0 px-3.5 py-2.5 bg-slate-50/80 border-b border-slate-200 space-y-2 text-xs">
          <div className="flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <select
              value={selectedClientId}
              onChange={(e) => handleSelectClient(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
            >
              <option value="">Consumidor Final (Contado)</option>
              {clients.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name} • {c.rncOrCedula}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setNewClientModalOpen(true)}
              className="min-h-[44px] inline-flex items-center gap-1 px-3 rounded-xl bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800 shrink-0 cursor-pointer"
              title="Crear nuevo cliente"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Nuevo</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDiscountBar((prev) => !prev)}
              className={`min-h-[44px] inline-flex items-center gap-1 px-2.5 rounded-xl border text-[11px] font-bold shrink-0 transition-colors cursor-pointer ${
                showDiscountBar || totals.discountTotal > 0 || appliedPromoCode
                  ? 'bg-teal-50 border-teal-300 text-teal-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              title="Aplicar descuento o cupón promocional"
            >
              <Tag className="w-3.5 h-3.5" />
              <span>
                {totals.discountTotal > 0
                  ? `-RD$${Math.round(totals.discountTotal)}`
                  : 'Desc.'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-200/75">
            <button
              type="button"
              onClick={() => setIsFiscal(false)}
              className={`min-h-[44px] rounded-lg font-bold transition-all cursor-pointer ${
                !isFiscal
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              Recibo Interno
            </button>
            <button
              type="button"
              onClick={() => setIsFiscal(true)}
              className={`min-h-[44px] rounded-lg font-bold transition-all cursor-pointer ${
                isFiscal
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              Factura Fiscal (NCF)
            </button>
          </div>

          {isFiscal && (
            <div className="grid grid-cols-12 gap-1.5">
              <select
                value={ncfType}
                onChange={(e) => setNcfType(e.target.value as 'B01' | 'B02')}
                className="col-span-4 min-h-[44px] rounded-xl border border-slate-200 bg-white px-2 font-mono text-[11px] font-bold"
              >
                <option value="B01">B01 • Créd.</option>
                <option value="B02">B02 • Cons.</option>
              </select>
              <input
                type="text"
                placeholder="Razón Social"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="col-span-4 min-h-[44px] rounded-xl border border-slate-200 bg-white px-2.5 text-[11px]"
              />
              <input
                type="text"
                placeholder={isFiscal ? 'RNC / Cédula *' : 'RNC / Cédula'}
                value={customerRnc}
                onChange={(e) => {
                  setCustomerRnc(e.target.value);
                  setCheckoutError(null);
                }}
                className={`col-span-4 min-h-[44px] rounded-xl border bg-white px-2.5 font-mono text-[11px] ${
                  isFiscal &&
                  customerRnc.replace(/\D/g, '').length !== 9 &&
                  customerRnc.replace(/\D/g, '').length !== 11
                    ? 'border-amber-400 bg-amber-50/40'
                    : 'border-slate-200'
                }`}
              />
            </div>
          )}

          {(showDiscountBar || totals.discountTotal > 0 || appliedPromoCode) && (
            <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <select
                    value={globalDiscountType}
                    onChange={(e) =>
                      setGlobalDiscountType(
                        e.target.value as 'PERCENT' | 'FIXED'
                      )
                    }
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold"
                  >
                    <option value="PERCENT">% Desc.</option>
                    <option value="FIXED">RD$ Fijo</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={globalDiscountVal}
                    onChange={(e) => {
                      setGlobalDiscountVal(Number(e.target.value));
                      setAppliedPromoCode('');
                    }}
                    className="w-20 min-h-[44px] rounded-xl border border-slate-200 px-2.5 font-mono text-xs font-bold"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Cupón"
                    value={promoCodeInput}
                    onChange={(e) =>
                      setPromoCodeInput(e.target.value.toUpperCase())
                    }
                    className="w-24 min-h-[44px] rounded-xl border border-slate-200 px-2.5 font-mono text-xs uppercase"
                  />
                  <button
                    type="button"
                    onClick={handleApplyPromoCode}
                    className="min-h-[44px] px-3 rounded-xl bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
              {appliedPromoCode && (
                <div className="text-[11px] font-mono font-bold text-teal-700">
                  Cupón activo: {appliedPromoCode}
                </div>
              )}
            </div>
          )}
        </div>

        {/* LISTA CINTA REGISTRADORA: TAP-TO-EDIT */}
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
          {cart.length === 0 ? (
            <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center space-y-2 p-6">
              <Package className="w-8 h-8 text-slate-300" />
              <p className="text-xs font-semibold text-slate-500">
                Cinta de venta vacía
              </p>
              <p className="text-[11px] text-slate-400 max-w-[240px]">
                Escanea un código de barras o toca cualquier SKU para agregarlo.
              </p>
            </div>
          ) : (
            cart.map((item) => {
              const isExpanded = expandedCartItemId === item.id;
              const extrasSum = (item.extras || []).reduce(
                (s, e) => s + (Number(e.price) || 0),
                0
              );
              const effectiveUnit = roundCurrency(item.unitPrice + extrasSum);
              const lineNet = Math.max(
                0,
                roundCurrency(
                  item.quantity * effectiveUnit - (item.discount || 0)
                )
              );

              return (
                <div
                  key={item.id}
                  className="px-3.5 py-2.5 space-y-2 text-xs hover:bg-slate-50/80 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCartItemId(isExpanded ? null : item.id)
                    }
                    className="w-full flex items-start gap-2.5 text-left py-1 cursor-pointer"
                  >
                    <span className="min-w-[34px] px-2 py-1 rounded-lg bg-slate-900 text-white font-mono text-xs font-extrabold text-center tabular-nums shrink-0">
                      {item.quantity}×
                    </span>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-[13px] font-bold text-slate-900 leading-snug">
                        {item.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-500">
                        <span>
                          RD${' '}
                          {effectiveUnit.toLocaleString('es-DO', {
                            minimumFractionDigits: 2,
                          })}{' '}
                          / {item.unit}
                        </span>
                        {item.discount && item.discount > 0 ? (
                          <span className="text-rose-600 font-bold">
                            (-RD$ {item.discount})
                          </span>
                        ) : null}
                        {(item.extras || []).map((ex) => (
                          <span
                            key={ex.id}
                            className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800 font-sans text-[10px] font-bold"
                          >
                            +{ex.name}
                          </span>
                        ))}
                        {item.notes && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-sans text-[10px] font-semibold">
                            {item.notes}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex items-center gap-1">
                      <span className="font-mono font-extrabold text-sm text-slate-900 tabular-nums">
                        RD${' '}
                        {lineNet.toLocaleString('es-DO', {
                          minimumFractionDigits: 2,
                        })}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                          isExpanded ? 'rotate-180 text-slate-900' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {/* EDITOR TÁCTIL EXPANDIDO AL TOCAR LA LÍNEA */}
                  {(isExpanded || allowPriceOverride) && (
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(item.id, -1)}
                            className="w-12 h-12 min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl border border-slate-300 border-b-2 bg-white hover:bg-slate-100 active:scale-95 transition-all cursor-pointer"
                            title="Disminuir cantidad"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="w-8 text-center font-mono font-extrabold text-sm tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(item.id, 1)}
                            className="w-12 h-12 min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl border border-slate-300 border-b-2 bg-white hover:bg-slate-100 active:scale-95 transition-all cursor-pointer"
                            title="Aumentar cantidad"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="min-h-[48px] px-3.5 flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs transition-colors cursor-pointer"
                          title="Eliminar línea del carrito"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Quitar</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-12 gap-2">
                        <div className="col-span-4">
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                            Precio Unit.
                          </label>
                          {allowPriceOverride ? (
                            <input
                              type="number"
                              min={0}
                              value={item.unitPrice}
                              onChange={(e) =>
                                handleUpdateItemField(
                                  item.id,
                                  'unitPrice',
                                  Number(e.target.value)
                                )
                              }
                              className="w-full min-h-[40px] rounded-lg border border-amber-300 bg-white px-2 font-mono text-[11px] font-bold"
                            />
                          ) : (
                            <div className="w-full min-h-[40px] flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2 font-mono text-[11px] font-bold text-slate-600 select-none tabular-nums">
                              RD${' '}
                              {item.unitPrice.toLocaleString('es-DO', {
                                minimumFractionDigits: 2,
                              })}
                            </div>
                          )}
                        </div>
                        <div className="col-span-4">
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                            Desc. (RD$)
                          </label>
                          {allowPriceOverride ? (
                            <input
                              type="number"
                              min={0}
                              value={item.discount || 0}
                              onChange={(e) =>
                                handleUpdateItemField(
                                  item.id,
                                  'discount',
                                  Number(e.target.value)
                                )
                              }
                              className="w-full min-h-[40px] rounded-lg border border-amber-300 bg-white px-2 font-mono text-[11px] font-bold"
                            />
                          ) : (
                            <div className="w-full min-h-[40px] flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2 font-mono text-[11px] text-slate-500 select-none tabular-nums">
                              RD$ {(item.discount || 0).toFixed(2)}
                            </div>
                          )}
                        </div>
                        <div className="col-span-4">
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                            Nota / Serial
                          </label>
                          <input
                            type="text"
                            placeholder="Opcional"
                            value={item.notes || ''}
                            onChange={(e) =>
                              handleUpdateItemField(
                                item.id,
                                'notes',
                                e.target.value
                              )
                            }
                            className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-white px-2 text-[11px]"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* FOOTER FIJO ANCLADO ABAJO (TOTALES + MÉTODO + COBRAR) */}
        <div className="shrink-0 p-3.5 bg-slate-50 border-t border-slate-200 space-y-2.5 text-xs">
          <div className="space-y-1 font-mono">
            {totals.discountTotal > 0 && (
              <div className="flex justify-between text-rose-600 text-[11px] tabular-nums">
                <span>Descuentos:</span>
                <span>
                  - RD${' '}
                  {totals.discountTotal.toLocaleString('es-DO', {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
            )}

            <div className="flex justify-between text-slate-600 text-[11px] tabular-nums">
              <span>Subtotal Neto:</span>
              <span>
                RD${' '}
                {totals.netSubtotal.toLocaleString('es-DO', {
                  minimumFractionDigits: 2,
                })}
              </span>
            </div>

            {isFiscal && (
              <div className="flex justify-between text-slate-800 text-[11px] tabular-nums">
                <span>18% ITBIS:</span>
                <span>
                  RD${' '}
                  {totals.itbisAmount.toLocaleString('es-DO', {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
            )}

            <div className="flex justify-between items-baseline text-lg font-extrabold text-slate-900 pt-1.5 border-t border-slate-200 tabular-nums">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 font-sans">
                TOTAL A COBRAR
              </span>
              <span>
                RD${' '}
                {totals.totalAmount.toLocaleString('es-DO', {
                  minimumFractionDigits: 2,
                })}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMethod(m)}
                className={`min-h-[44px] px-2 rounded-xl font-bold border text-xs transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  paymentMethod === m
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {m === 'EFECTIVO'
                  ? 'Efectivo'
                  : m === 'TRANSFERENCIA'
                    ? 'Transferencia'
                    : 'Tarjeta'}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => {
              if (cart.length === 0) return;
              setCheckoutError(null);
              setCashTendered('');
              setCashCheckoutModalOpen(true);
            }}
            className="w-full min-h-[54px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-all tabular-nums cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              COBRAR · RD${' '}
              {totals.totalAmount.toLocaleString('es-DO', {
                minimumFractionDigits: 2,
              })}
            </span>
          </button>
        </div>
      </div>

      {/* BARRA FLOTANTE INFERIOR EN MÓVIL CUANDO HAY ÍTEMS EN EL CARRITO */}
      {cart.length > 0 && !mobileCartDrawerOpen && (
        <div className="fixed bottom-16 inset-x-3 z-30 lg:hidden p-3 rounded-2xl bg-[#0F141F] text-white flex items-center justify-between shadow-2xl border border-white/15">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-500 text-slate-950 font-mono font-extrabold text-xs flex items-center justify-center tabular-nums">
              {cartUnitCount}
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-300 block">
                Total en Carrito
              </span>
              <span className="text-sm font-mono font-extrabold text-white tabular-nums">
                RD${' '}
                {totals.totalAmount.toLocaleString('es-DO', {
                  minimumFractionDigits: 2,
                })}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileCartDrawerOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Cobrar ({cartUnitCount})</span>
          </button>
        </div>
      )}

      {/* MODAL DE COBRO 2 COLUMNAS (max-w-2xl) CON TOUCHNUMPAD */}
      {cashCheckoutModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900">
            <div className="shrink-0 p-4 bg-[#0F141F] text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold">
                  Cobro en Terminal • POS
                </h3>
                <p className="text-xs text-slate-300">
                  {customerName}{' '}
                  {isFiscal ? `(${ncfType} • +18% ITBIS)` : '(Recibo Interno)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCashCheckoutModalOpen(false)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
              {checkoutError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {checkoutError}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                {/* Columna Izquierda: Fiscal, Cliente, Método de Pago, Resumen */}
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setIsFiscal(false);
                        setCheckoutError(null);
                      }}
                      className={`min-h-[44px] px-2 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        !isFiscal
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Interno</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsFiscal(true);
                        setCheckoutError(null);
                      }}
                      className={`min-h-[44px] px-2 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        isFiscal
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Con NCF (18%)</span>
                    </button>
                  </div>

                  {isFiscal && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['B02', 'B01'] as const).map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setNcfType(type)}
                          className={`min-h-[44px] rounded-xl font-bold border transition-all cursor-pointer ${
                            ncfType === type
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {type === 'B01'
                            ? 'B01 • Crédito Fiscal'
                            : 'B02 • Consumo'}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Cliente y Comprobante
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Nombre o Razón Social"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={customerRnc}
                        onChange={(e) => {
                          setCustomerRnc(e.target.value);
                          setCheckoutError(null);
                        }}
                        placeholder={isFiscal ? 'RNC / Cédula *' : 'RNC / Cédula'}
                        className={`min-h-[44px] px-3 rounded-xl border font-mono ${
                          isFiscal &&
                          customerRnc.replace(/\D/g, '').length !== 9 &&
                          customerRnc.replace(/\D/g, '').length !== 11
                            ? 'border-amber-400 bg-amber-50/40'
                            : 'border-slate-200'
                        }`}
                      />
                      <input
                        type="text"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="WhatsApp"
                        className="min-h-[44px] px-3 rounded-xl border border-slate-200 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Método de Pago
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'EFECTIVO', label: 'Efectivo', icon: Banknote },
                          { id: 'TARJETA', label: 'Tarjeta', icon: CreditCard },
                          {
                            id: 'TRANSFERENCIA',
                            label: 'Transf.',
                            icon: Landmark,
                          },
                        ] as const
                      ).map((m) => {
                        const Icon = m.icon;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setPaymentMethod(m.id)}
                            className={`min-h-[48px] px-2 rounded-xl border font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                              paymentMethod === m.id
                                ? 'bg-emerald-50 border-emerald-600 text-emerald-900 shadow-xs'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{m.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200">
                      <span className="text-[10px] font-semibold text-slate-500 block">
                        Total a Cobrar
                      </span>
                      <span className="font-mono font-extrabold text-sm text-slate-900 tabular-nums">
                        RD${' '}
                        {totals.totalAmount.toLocaleString('es-DO', {
                          minimumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-slate-300">
                      <label className="text-[10px] font-semibold text-slate-500 block">
                        Recibido (RD$)
                      </label>
                      {paymentMethod === 'EFECTIVO' ? (
                        <input
                          type="number"
                          min={0}
                          autoFocus
                          placeholder="0.00"
                          value={cashTendered}
                          onChange={(e) => setCashTendered(e.target.value)}
                          className="w-full font-mono font-extrabold text-sm text-slate-900 focus:outline-none tabular-nums"
                        />
                      ) : (
                        <span className="font-mono font-extrabold text-sm text-slate-900 tabular-nums">
                          RD${' '}
                          {totals.totalAmount.toLocaleString('es-DO', {
                            minimumFractionDigits: 2,
                          })}
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200">
                      <span className="text-[10px] font-semibold text-teal-700 block">
                        Devuelta
                      </span>
                      <span className="font-mono font-extrabold text-sm text-teal-900 tabular-nums">
                        RD${' '}
                        {changeDue.toLocaleString('es-DO', {
                          minimumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Columna Derecha: TouchNumpad */}
                <div>
                  {paymentMethod === 'EFECTIVO' ? (
                    <TouchNumpad
                      value={cashTendered}
                      onChange={setCashTendered}
                      exactAmount={totals.totalAmount}
                      label="Teclado Táctil — Efectivo Recibido"
                    />
                  ) : (
                    <div className="h-full min-h-[260px] rounded-2xl border border-slate-200 bg-slate-50 p-5 flex flex-col items-center justify-center text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                        {paymentMethod === 'TARJETA' ? (
                          <CreditCard className="w-6 h-6" />
                        ) : (
                          <Landmark className="w-6 h-6" />
                        )}
                      </div>
                      <div className="space-y-1">
                        <h4 className="text-sm font-extrabold text-slate-900">
                          Cobro por{' '}
                          {paymentMethod === 'TARJETA'
                            ? 'Tarjeta (Verifone / POS)'
                            : 'Transferencia Bancaria'}
                        </h4>
                        <p className="text-xs text-slate-500 max-w-xs">
                          Monto exacto a confirmar:{' '}
                          <strong className="font-mono text-slate-900 tabular-nums">
                            RD${' '}
                            {totals.totalAmount.toLocaleString('es-DO', {
                              minimumFractionDigits: 2,
                            })}
                          </strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('EFECTIVO')}
                        className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        Cambiar a Efectivo (Teclado)
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="shrink-0 p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCashCheckoutModalOpen(false)}
                className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCompleteSale}
                className="flex-1 sm:flex-initial min-h-[48px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Confirmar Cobro e Imprimir</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL COMPARTIDO DE CUADRE Y CIERRE DE CAJA DEL TURNO (CORTE X / Z) */}
      <CashShiftModal
        open={cashShiftModalOpen}
        onClose={() => setCashShiftModalOpen(false)}
        activeBrand={activeBrand}
        corporate={corporate}
        onPrintReport={(report) => setPrintData(report)}
        onToast={showToast}
      />

      {/* MODAL DE AUTORIZACIÓN DE SUPERVISOR (PIN ADMIN) PARA PRECIO LIBRE */}
      {supervisorPinModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-sm w-full overflow-hidden text-slate-900">
            <div className="p-5 bg-[#0F141F] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
                  <KeyRound className="w-4 h-4 text-amber-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">
                    Autorización de Supervisor
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Ingrese PIN de un usuario ADMIN para habilitar Precio Libre
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSupervisorPinModalOpen(false)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="text-center space-y-1">
                <p className="text-xs text-slate-600">
                  Operador actual:{' '}
                  <strong className="text-slate-900">
                    {currentUser.name} ({currentUser.role})
                  </strong>
                </p>
                <div className="flex items-center justify-center gap-2.5 py-2">
                  {[0, 1, 2, 3].map((idx) => {
                    const filled = supervisorPinInput.length > idx;
                    return (
                      <div
                        key={idx}
                        className={`w-3.5 h-3.5 rounded-full transition-all ${
                          filled
                            ? 'bg-amber-500 scale-110'
                            : 'bg-slate-200 border border-slate-300'
                        }`}
                      />
                    );
                  })}
                </div>
                {supervisorPinError && (
                  <p className="text-xs font-semibold text-rose-600">
                    {supervisorPinError}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handleSupervisorPinDigit(digit)}
                    className="min-h-[48px] py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-900 active:text-white text-slate-900 font-mono text-base font-extrabold transition-colors border border-slate-200 border-b-2"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setSupervisorPinInput('');
                    setSupervisorPinError(null);
                  }}
                  className="min-h-[48px] py-2.5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold border border-rose-200 border-b-2"
                >
                  Borrar
                </button>
                <button
                  type="button"
                  onClick={() => handleSupervisorPinDigit('0')}
                  className="min-h-[48px] py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-900 active:text-white text-slate-900 font-mono text-base font-extrabold transition-colors border border-slate-200 border-b-2"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!validateSupervisorPin(supervisorPinInput)) {
                      setSupervisorPinError(
                        'PIN de Supervisor (ADMIN) inválido.'
                      );
                    }
                  }}
                  className="min-h-[48px] py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-amber-400 text-xs font-extrabold"
                >
                  Autorizar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CREACIÓN RÁPIDA DE CLIENTE */}
      {newClientModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden text-slate-900">
            <div className="px-6 py-4 bg-[#0F141F] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Nuevo Cliente Rápido</h3>
              <button
                type="button"
                onClick={() => setNewClientModalOpen(false)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleQuickCreateClient}
              className="p-6 space-y-4 text-xs"
            >
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Nombre o Razón Social *
                </label>
                <input
                  type="text"
                  required
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">
                    RNC (9) o Cédula (11)
                  </label>
                  <input
                    type="text"
                    value={newClientRnc}
                    onChange={(e) => setNewClientRnc(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">
                    Teléfono (WhatsApp)
                  </label>
                  <input
                    type="text"
                    value={newClientPhone}
                    onChange={(e) => setNewClientPhone(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Comprobante Preferido
                </label>
                <select
                  value={newClientPrefNcf}
                  onChange={(e) =>
                    setNewClientPrefNcf(e.target.value as 'B01' | 'B02')
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 px-3 bg-white font-mono"
                >
                  <option value="B01">B01 • Crédito Fiscal</option>
                  <option value="B02">B02 • Consumo</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setNewClientModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[48px] px-5 rounded-xl bg-slate-900 text-white font-bold"
                >
                  Guardar y Seleccionar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* POP-UP DE OPCIONES Y TÉRMINOS AL SELECCIONAR PRODUCTO CONFIGURABLE */}
      <ProductOptionsModal
        product={configuringProduct}
        confirmLabel="Agregar al Carrito"
        onClose={() => setConfiguringProduct(null)}
        onConfirm={(payload) => {
          if (configuringProduct) {
            handleAddToCart(configuringProduct, payload);
            setConfiguringProduct(null);
          }
        }}
      />

      {/* MODAL DE IMPRESIÓN Y WHATSAPP */}
      <InvoicePrintModal
        data={printData}
        onClose={() => setPrintData(null)}
      />
    </div>
  );
};
