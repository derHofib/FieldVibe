import { useParams } from "react-router-dom";

import { BoardEditor } from "./BoardEditor";

export function OfficeBoardPage() {
  const { id } = useParams<{ id: string }>();
  if (!id) return null;
  return <BoardEditor boardId={id} />;
}
