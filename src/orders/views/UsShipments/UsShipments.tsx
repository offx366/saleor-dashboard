import { WindowTitle } from "@dashboard/components/WindowTitle";

import { UsShipmentsPage } from "../../components/UsShipmentsPage/UsShipmentsPage";

const UsShipments = (): JSX.Element => (
  <>
    <WindowTitle title="US shipments" />
    <UsShipmentsPage />
  </>
);

export default UsShipments;
