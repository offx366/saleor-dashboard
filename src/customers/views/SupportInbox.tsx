import { WindowTitle } from "@dashboard/components/WindowTitle";

import { SupportInboxPage } from "../components/SupportInbox/SupportInboxPage";

const SupportInbox = (): JSX.Element => (
  <>
    <WindowTitle title="Support inbox" />
    <SupportInboxPage />
  </>
);

export default SupportInbox;
