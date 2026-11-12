import { WindowTitle } from "@dashboard/components/WindowTitle";
import { type RouteComponentProps } from "react-router-dom";

import { TicketPage } from "../components/SupportInbox/TicketPage";

const SupportTicket = ({ match }: RouteComponentProps<{ id: string }>): JSX.Element => (
  <>
    <WindowTitle title="Support ticket" />
    <TicketPage id={Number(decodeURIComponent(match.params.id))} />
  </>
);

export default SupportTicket;
