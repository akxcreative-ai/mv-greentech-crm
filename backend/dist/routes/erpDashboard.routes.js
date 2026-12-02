"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
router.use(auth_1.verifyToken);
const ERP_ROLES = [
    'ADMINISTRATOR',
    'DIRECTOR',
    'PURCHASE_STORES',
    'PRODUCTION',
    'QUALITY',
    'DISPATCH',
];
// GET /dashboard - Live Supply Chain & ERP KPIs directly from database
router.get('/dashboard', (0, auth_1.requireRole)(...ERP_ROLES), async (_req, res, next) => {
    try {
        const [activeSalesOrders, pendingSoApprovals, pendingPrApprovals, activePurchaseOrders, inventorySummary, lowStockCount, quarantinedCount, productionActive, productionMaterialPending, qualityPending, readyForDispatch, deliveredOrders, recentApprovals, recentStockMovements,] = await Promise.all([
            prisma_1.prisma.order.count({ where: { erpStatus: { notIn: ['COMPLETED', 'CANCELLED', 'REJECTED'] } } }),
            prisma_1.prisma.order.count({ where: { approvalStatus: 'PENDING' } }),
            prisma_1.prisma.purchaseRequest.count({ where: { approvalStatus: 'PENDING' } }),
            prisma_1.prisma.purchaseOrder.count({ where: { status: { in: ['ISSUED', 'PARTIALLY_RECEIVED'] } } }),
            prisma_1.prisma.inventory.aggregate({
                _count: { id: true },
                _sum: { physicalStock: true, reservedQty: true, availableStock: true, quarantinedQty: true },
            }),
            prisma_1.prisma.inventory.findMany({
                select: { availableStock: true, minStockLevel: true, quarantinedQty: true },
            }),
            prisma_1.prisma.inventory.count({ where: { quarantinedQty: { gt: 0 } } }),
            prisma_1.prisma.productionOrder.count({ where: { status: { in: ['READY_TO_START', 'IN_PROGRESS', 'PLANNED'] } } }),
            prisma_1.prisma.productionOrder.count({ where: { status: 'MATERIAL_PENDING' } }),
            prisma_1.prisma.productionOrder.count({ where: { status: 'QUALITY_INSPECTION' } }),
            prisma_1.prisma.order.count({ where: { erpStatus: { in: ['READY_FOR_DISPATCH', 'PARTIALLY_DISPATCHED'] } } }),
            prisma_1.prisma.order.count({ where: { erpStatus: { in: ['DELIVERED', 'COMPLETED'] } } }),
            prisma_1.prisma.approvalLog.findMany({
                take: 8,
                orderBy: { createdAt: 'desc' },
                include: { actedBy: { select: { firstName: true, lastName: true, role: true } } },
            }),
            prisma_1.prisma.stockTransaction.findMany({
                take: 10,
                orderBy: { createdAt: 'desc' },
                include: {
                    item: { select: { itemCode: true, description: true } },
                    createdBy: { select: { firstName: true, lastName: true } },
                },
            }),
        ]);
        const lowStockItems = lowStockCount.filter((r) => Number(r.availableStock) <= Number(r.minStockLevel)).length;
        res.json({
            success: true,
            data: {
                kpis: {
                    activeSalesOrders,
                    pendingSoApprovals,
                    materialDeficiencies: productionMaterialPending,
                    pendingPrApprovals,
                    activePurchaseOrders,
                    totalSkus: inventorySummary._count.id,
                    totalPhysicalStock: Number(inventorySummary._sum.physicalStock || 0),
                    totalReservedStock: Number(inventorySummary._sum.reservedQty || 0),
                    totalAvailableStock: Number(inventorySummary._sum.availableStock || 0),
                    lowStockItems,
                    quarantinedItems: quarantinedCount,
                    productionActive,
                    productionMaterialPending,
                    qualityPending,
                    readyForDispatch,
                    deliveredOrders,
                },
                recentApprovals,
                recentStockMovements,
            },
        });
    }
    catch (error) {
        next(error);
    }
});
// GET /reports/:reportType - Queryable Supply Chain Reports (JSON or CSV download)
router.get('/reports/:reportType', (0, auth_1.requireRole)(...ERP_ROLES), async (req, res, next) => {
    try {
        const { reportType } = req.params;
        const { fromDate, toDate, status, partCode, format } = req.query;
        const dateFilter = {};
        if (fromDate)
            dateFilter.gte = new Date(fromDate);
        if (toDate) {
            const d = new Date(toDate);
            d.setHours(23, 59, 59, 999);
            dateFilter.lte = d;
        }
        const hasDate = Object.keys(dateFilter).length > 0;
        let rows = [];
        switch (reportType) {
            case 'sales-orders': {
                const orders = await prisma_1.prisma.order.findMany({
                    where: {
                        ...(hasDate ? { orderDate: dateFilter } : {}),
                        ...(status ? { erpStatus: status } : {}),
                    },
                    include: { customer: { select: { name: true, city: true } }, quotation: { select: { quotationNumber: true } } },
                    orderBy: { orderDate: 'desc' },
                });
                rows = orders.map((o) => ({
                    OrderNumber: o.orderNumber,
                    Date: o.orderDate.toISOString().split('T')[0],
                    Customer: o.customer.name,
                    QuotationRef: o.quotation?.quotationNumber || 'Direct',
                    CustomerPO: o.customerPoNumber || '',
                    TotalAmount: Number(o.totalAmount),
                    Currency: o.currency,
                    ApprovalStatus: o.approvalStatus,
                    ErpStatus: o.erpStatus,
                }));
                break;
            }
            case 'inventory': {
                const inv = await prisma_1.prisma.inventory.findMany({
                    where: partCode ? { item: { itemCode: { contains: partCode, mode: 'insensitive' } } } : undefined,
                    include: { item: { select: { itemCode: true, description: true, category: true, unit: true } } },
                    orderBy: { item: { itemCode: 'asc' } },
                });
                rows = inv.map((r) => ({
                    PartCode: r.item.itemCode,
                    Description: r.item.description,
                    Category: r.item.category || '',
                    Opening: Number(r.openingStock),
                    Received: Number(r.receivedQty),
                    Issued: Number(r.issuedQty),
                    Reserved: Number(r.reservedQty),
                    Physical: Number(r.physicalStock),
                    Quarantined: Number(r.quarantinedQty),
                    Available: Number(r.availableStock),
                    MinLevel: Number(r.minStockLevel),
                    Unit: r.unit,
                }));
                break;
            }
            case 'stock-movements': {
                const txs = await prisma_1.prisma.stockTransaction.findMany({
                    where: {
                        ...(hasDate ? { createdAt: dateFilter } : {}),
                        ...(partCode ? { item: { itemCode: { contains: partCode, mode: 'insensitive' } } } : {}),
                    },
                    include: { item: { select: { itemCode: true, description: true } }, createdBy: { select: { firstName: true, lastName: true } } },
                    orderBy: { createdAt: 'desc' },
                    take: 500,
                });
                rows = txs.map((t) => ({
                    Date: t.createdAt.toISOString().split('T')[0],
                    PartCode: t.item.itemCode,
                    Description: t.item.description,
                    Type: t.type,
                    Quantity: Number(t.quantity),
                    BalanceAfter: Number(t.balanceAfter),
                    Reference: t.referenceNumber || t.referenceType || '',
                    Remarks: t.remarks || '',
                    By: t.createdBy ? `${t.createdBy.firstName} ${t.createdBy.lastName}` : 'System',
                }));
                break;
            }
            case 'purchase': {
                const pos = await prisma_1.prisma.purchaseOrder.findMany({
                    where: {
                        ...(hasDate ? { orderDate: dateFilter } : {}),
                        ...(status ? { status: status } : {}),
                    },
                    include: { vendor: { select: { vendorCode: true, name: true } } },
                    orderBy: { orderDate: 'desc' },
                });
                rows = pos.map((p) => ({
                    PONumber: p.poNumber,
                    Date: p.orderDate.toISOString().split('T')[0],
                    VendorCode: p.vendor.vendorCode,
                    VendorName: p.vendor.name,
                    TotalAmount: Number(p.totalAmount),
                    Currency: p.currency,
                    Status: p.status,
                }));
                break;
            }
            case 'vendors': {
                const vendors = await prisma_1.prisma.vendor.findMany({
                    include: { _count: { select: { purchaseOrders: true, goodsReceipts: true } } },
                    orderBy: { name: 'asc' },
                });
                rows = vendors.map((v) => ({
                    VendorCode: v.vendorCode,
                    Name: v.name,
                    Contact: v.contactPerson || '',
                    Mobile: v.mobile || '',
                    Email: v.email || '',
                    GSTIN: v.gstNumber || '',
                    Category: v.productCategory || '',
                    TotalPOs: v._count.purchaseOrders,
                    TotalGRNs: v._count.goodsReceipts,
                    Status: v.status,
                }));
                break;
            }
            case 'grns': {
                const grns = await prisma_1.prisma.goodsReceipt.findMany({
                    where: hasDate ? { receivedDate: dateFilter } : undefined,
                    include: { vendor: { select: { name: true } }, purchaseOrder: { select: { poNumber: true } }, items: true },
                    orderBy: { receivedDate: 'desc' },
                });
                rows = grns.map((g) => ({
                    GRNNumber: g.grnNumber,
                    ReceivedDate: g.receivedDate.toISOString().split('T')[0],
                    PONumber: g.purchaseOrder.poNumber,
                    Vendor: g.vendor.name,
                    InvoiceNo: g.invoiceNumber,
                    ItemsCount: g.items.length,
                    TotalAccepted: g.items.reduce((s, i) => s + Number(i.acceptedQty), 0),
                    TotalRejected: g.items.reduce((s, i) => s + Number(i.rejectedQty), 0),
                }));
                break;
            }
            case 'production': {
                const prods = await prisma_1.prisma.productionOrder.findMany({
                    where: {
                        ...(hasDate ? { createdAt: dateFilter } : {}),
                        ...(status ? { status: status } : {}),
                    },
                    include: { order: { select: { orderNumber: true, customer: { select: { name: true } } } } },
                    orderBy: { createdAt: 'desc' },
                });
                rows = prods.map((p) => ({
                    ProductionID: p.productionNumber,
                    SalesOrder: p.order.orderNumber,
                    Customer: p.order.customer.name,
                    PartCode: p.partCode,
                    Product: p.productDescription,
                    PlannedQty: Number(p.plannedQty),
                    ProducedQty: Number(p.producedQty),
                    RejectedQty: Number(p.rejectedQty),
                    RemainingQty: Number(p.remainingQty),
                    MaterialsIssued: p.materialsIssued ? 'Yes' : 'No',
                    Status: p.status,
                }));
                break;
            }
            case 'quality': {
                const qcs = await prisma_1.prisma.qualityInspection.findMany({
                    where: hasDate ? { inspectionDate: dateFilter } : undefined,
                    include: {
                        productionOrder: { select: { productionNumber: true } },
                        inspector: { select: { firstName: true, lastName: true } },
                    },
                    orderBy: { inspectionDate: 'desc' },
                });
                rows = qcs.map((q) => ({
                    InspectionID: q.inspectionNumber,
                    Date: q.inspectionDate.toISOString().split('T')[0],
                    ProductionID: q.productionOrder.productionNumber,
                    PartCode: q.partCode,
                    Inspected: Number(q.inspectedQty),
                    Accepted: Number(q.acceptedQty),
                    Rejected: Number(q.rejectedQty),
                    Inspector: `${q.inspector.firstName} ${q.inspector.lastName}`,
                    Status: q.status,
                }));
                break;
            }
            case 'dispatches':
            case 'deliveries': {
                const dispatches = await prisma_1.prisma.dispatch.findMany({
                    where: {
                        ...(hasDate ? { dispatchDate: dateFilter } : {}),
                        ...(reportType === 'deliveries' ? { status: 'DELIVERED' } : {}),
                    },
                    include: {
                        order: { select: { orderNumber: true } },
                        customer: { select: { name: true } },
                        deliveryConfirmation: true,
                    },
                    orderBy: { dispatchDate: 'desc' },
                });
                rows = dispatches.map((d) => ({
                    DispatchID: d.dispatchNumber,
                    DispatchDate: d.dispatchDate.toISOString().split('T')[0],
                    SalesOrder: d.order.orderNumber,
                    Customer: d.customer.name,
                    Transporter: d.transporter || '',
                    VehicleNo: d.vehicleNumber || '',
                    EWayBill: d.ewayBillNumber || '',
                    Challan: d.deliveryChallanNumber || '',
                    Status: d.status,
                    DeliveredAt: d.deliveryConfirmation ? d.deliveryConfirmation.deliveredAt.toISOString().split('T')[0] : '',
                    ReceivedBy: d.deliveryConfirmation?.receivedByName || '',
                }));
                break;
            }
            default: {
                res.status(400).json({ success: false, error: `Unknown report type: ${reportType}` });
                return;
            }
        }
        if (format === 'csv') {
            const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
            const csvLines = [
                headers.join(','),
                ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
            ];
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="erp_${reportType}_${new Date().toISOString().split('T')[0]}.csv"`);
            res.send(csvLines.join('\n'));
            return;
        }
        res.json({ success: true, data: rows });
    }
    catch (error) {
        next(error);
    }
});
exports.default = router;
