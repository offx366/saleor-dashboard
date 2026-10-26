import { WindowTitle } from "@dashboard/components/WindowTitle";

import { ProcurementPage } from "../../components/Procurement/ProcurementPage";

const Procurement = (): JSX.Element => (
  <>
    <WindowTitle title="Procurement" />
    <ProcurementPage />
  </>
);

export default Procurement;
