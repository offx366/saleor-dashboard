// @ts-strict-ignore
import { ColumnPicker } from "@dashboard/components/Datagrid/ColumnPicker/ColumnPicker";
import { useColumns } from "@dashboard/components/Datagrid/ColumnPicker/useColumns";
import { Datagrid } from "@dashboard/components/Datagrid/Datagrid";
import {
  DatagridChangeStateContext,
  useDatagridChangeState,
} from "@dashboard/components/Datagrid/hooks/useDatagridChange";
import { useEmptyColumn } from "@dashboard/components/Datagrid/hooks/useEmptyColumn";
import { DatagridPagination } from "@dashboard/components/TablePagination";
import { type OrderListQuery } from "@dashboard/graphql";
import { getPrevLocationState } from "@dashboard/hooks/useBackLinkWithState";
import { useMediaQuery } from "@dashboard/hooks/useMediaQuery";
import { type OrderListUrlSortField } from "@dashboard/orders/urls";
import { type ListProps, type RelayToFlat, type SortPage } from "@dashboard/types";
import { CompactSelection, type GridMouseEventArgs, type Item } from "@glideapps/glide-data-grid";
import { Box } from "@saleor/macaw-ui-next";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { useLocation } from "react-router";

import { OrderListMobile } from "../OrderListMobile/OrderListMobile";
import { orderListStaticColumnAdapter, useGetCellContent } from "./datagrid";
import { messages } from "./messages";
import { OrderItemsPreview } from "./OrderItemsPreview";
import { useOrderEconomicsSummaries } from "./useOrderEconomicsSummaries";
import { useOrderTrackingSummaries } from "./useOrderTrackingSummaries";
import {
  canBeSorted,
  getColumnNameAndId,
  getOrdersRowsLength,
  orderOrderListColumns,
} from "./utils";

interface OrderListDatagridProps extends ListProps, SortPage<OrderListUrlSortField> {
  orders: RelayToFlat<OrderListQuery["orders"]>;
  onRowClick?: (id: string) => void;
  rowAnchor?: (id: string) => string;
  hasRowHover?: boolean;
  selectedOrderIds?: string[];
  onSelectOrderIds?: (indexes: number[], clearSelection: () => void) => void;
}

export const OrderListDatagrid = ({
  orders,
  disabled,
  settings,
  onUpdateListSettings,
  onSort,
  sort,
  onRowClick,
  hasRowHover,
  rowAnchor,
  selectedOrderIds = [],
  onSelectOrderIds,
}: OrderListDatagridProps) => {
  const location = useLocation();
  const intl = useIntl();
  const isMobile = useMediaQuery("(max-width: 767px)");
  const datagrid = useDatagridChangeState();
  const ordersLength = getOrdersRowsLength(orders, disabled);
  const handleColumnChange = useCallback(
    picked => {
      onUpdateListSettings("columns", picked.filter(Boolean));
    },
    [onUpdateListSettings],
  );
  const emptyColumn = useEmptyColumn();
  const memoizedStaticColumns = useMemo(
    () => orderListStaticColumnAdapter(emptyColumn, intl, sort),
    [emptyColumn, intl, sort],
  );
  const { handlers, staticColumns, visibleColumns, selectedColumns } = useColumns({
    // Version the persisted layout so staff accounts created before the
    // tracking column do not keep hiding it through legacy grid metadata.
    gridName: "order_list_country_tracking_comments_margin_procurement_v5",
    staticColumns: memoizedStaticColumns,
    selectedColumns: settings?.columns ?? [],
    mapColumnsOnSave: orderOrderListColumns,
    onSave: handleColumnChange,
  });
  const handleHeaderClick = useCallback(
    (col: number) => {
      const { columnName, columnId } = getColumnNameAndId(visibleColumns[col].id);

      if (canBeSorted(columnName)) {
        onSort(columnName, columnId);
      }
    },
    [visibleColumns, onSort],
  );
  const handleRowClick = useCallback(
    ([_, row]: Item) => {
      if (!onRowClick) {
        return;
      }

      const rowData = orders[row];

      onRowClick(rowData.id);
    },
    [onRowClick, orders],
  );
  const handleRowAnchor = useCallback(
    ([, row]: Item) => {
      if (!rowAnchor) {
        return;
      }

      const rowData = orders[row];

      return rowAnchor(rowData.id);
    },
    [rowAnchor, orders],
  );
  const orderIds = useMemo(() => orders?.map(order => order.id) ?? [], [orders]);
  const trackingEnabled = !isMobile && visibleColumns.some(column => column.id === "tracking");
  const tracking = useOrderTrackingSummaries(orderIds, trackingEnabled);
  const economicsEnabled =
    !isMobile &&
    visibleColumns.some(
      column => column.id === "margin" || column.id === "procurement" || column.id === "status",
    );
  const economics = useOrderEconomicsSummaries(orderIds, economicsEnabled);
  // The hovered row's items beside the pointer, after a short pause so moving across rows does not flicker.
  const [preview, setPreview] = useState<{ row: number; x: number; y: number } | null>(null);
  const previewTimer = useRef<number | undefined>(undefined);
  const handleRowHover = useCallback((args: GridMouseEventArgs): void => {
    window.clearTimeout(previewTimer.current);

    if (args.kind !== "cell") {
      setPreview(null);

      return;
    }

    const row = args.location[1];
    const x = args.bounds.x + args.localEventX;
    const y = args.bounds.y + args.localEventY;

    setPreview(current => (current && current.row === row ? { row, x, y } : null));
    previewTimer.current = window.setTimeout(() => setPreview({ row, x, y }), 350);
  }, []);

  useEffect(function stopPreviewTimer() {
    return function clear(): void {
      window.clearTimeout(previewTimer.current);
    };
  }, []);

  const previewOrder = preview ? orders?.[preview.row] : undefined;
  const previewLines = previewOrder ? economics.orders.get(previewOrder.id)?.lines ?? [] : [];
  const handleColumnMove = useCallback(
    (startIndex: number, endIndex: number): void => {
      const countryIndex = visibleColumns.findIndex(column => column.id === "country");
      const trackingIndex = visibleColumns.findIndex(column => column.id === "tracking");
      const commentsIndex = visibleColumns.findIndex(column => column.id === "comments");
      const fixedIndexes = [countryIndex, trackingIndex, commentsIndex].filter(index => index >= 0);
      const firstFixedIndex = fixedIndexes.length ? Math.min(...fixedIndexes) : -1;

      if (
        fixedIndexes.includes(startIndex) ||
        (firstFixedIndex >= 0 && endIndex >= firstFixedIndex)
      ) {
        return;
      }

      handlers.onMove(startIndex, endIndex);
    },
    [handlers, visibleColumns],
  );
  const getCellContent = useGetCellContent({
    columns: visibleColumns,
    orders,
    trackingByOrderId: tracking.orders,
    trackingLoading: tracking.loading,
    trackingHasError: tracking.hasError,
    trackingProviderError: tracking.providerError,
    economicsByOrderId: economics.orders,
    economicsLoading: economics.loading,
    economicsHasError: economics.hasError,
  });
  const selection = useMemo(
    () => ({
      columns: CompactSelection.empty(),
      rows: (orders ?? []).reduce(
        (rows, order, index) => (selectedOrderIds.includes(order.id) ? rows.add(index) : rows),
        CompactSelection.empty(),
      ),
    }),
    [orders, selectedOrderIds],
  );
  const onSelect = (indexes: number[]) =>
    onSelectOrderIds?.(indexes, () => onSelectOrderIds?.([], () => undefined));

  return (
    <Box __marginTop={ordersLength > 0 ? -1 : 0}>
      <DatagridChangeStateContext.Provider value={datagrid}>
        {isMobile ? (
          <OrderListMobile
            disabled={disabled}
            emptyText={intl.formatMessage(messages.emptyText)}
            onRowClick={onRowClick}
            orders={orders ?? []}
            rowAnchor={rowAnchor}
            selectedOrderIds={selectedOrderIds}
            onToggleSelection={
              onSelectOrderIds
                ? (id, checked) =>
                    onSelect(
                      (orders ?? []).flatMap((order, index) =>
                        (order.id === id ? checked : selectedOrderIds.includes(order.id))
                          ? [index]
                          : [],
                      ),
                    )
                : undefined
            }
          />
        ) : (
          <Datagrid
            readonly
            rowMarkers={onSelectOrderIds ? "checkbox-visible" : "none"}
            controlledSelection={onSelectOrderIds ? selection : undefined}
            onControlledSelectionChange={
              onSelectOrderIds ? value => onSelect(Array.from(value?.rows ?? [])) : undefined
            }
            loading={disabled}
            columnSelect="single"
            hasRowHover={hasRowHover}
            freezeColumns={2}
            verticalBorder={false}
            availableColumns={visibleColumns}
            onHeaderClicked={handleHeaderClick}
            emptyText={intl.formatMessage(messages.emptyText)}
            getCellContent={getCellContent}
            getCellError={() => false}
            menuItems={() => []}
            rows={getOrdersRowsLength(orders, disabled)}
            selectionActions={() => null}
            onColumnResize={handlers.onResize}
            onColumnMoved={handleColumnMove}
            renderColumnPicker={() => (
              <ColumnPicker
                staticColumns={staticColumns}
                selectedColumns={selectedColumns}
                onToggle={handlers.onToggle}
              />
            )}
            onRowClick={handleRowClick}
            rowAnchor={handleRowAnchor}
            navigatorOpts={{ state: getPrevLocationState(location) }}
            onRowHover={handleRowHover}
          />
        )}
        {!isMobile && preview && previewOrder && (
          <OrderItemsPreview
            number={previewOrder.number}
            customer={
              previewOrder.billingAddress
                ? `${previewOrder.billingAddress.firstName} ${previewOrder.billingAddress.lastName}`.trim()
                : previewOrder.userEmail
            }
            lines={previewLines}
            x={preview.x}
            y={preview.y}
          />
        )}

        <DatagridPagination
          component="div"
          settings={settings}
          disabled={disabled}
          onUpdateListSettings={onUpdateListSettings}
        />
      </DatagridChangeStateContext.Provider>
    </Box>
  );
};
