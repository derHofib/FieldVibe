import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";

import type { BoardNode, FormDaten } from "../types";

export function FormNode({ id, data, selected }: NodeProps<BoardNode>) {
  const { updateNodeData } = useReactFlow();
  const { label, form } = data as FormDaten;
  return (
    <div
      className={`flex h-[76px] w-[150px] items-center justify-center bg-fill p-2 text-center text-xs font-semibold text-label shadow-card ${
        form === "kreis" ? "rounded-full" : "rounded-xl"
      } ${selected ? "ring-2 ring-tint" : ""}`}
    >
      <Handle type="target" position={Position.Top} className="!h-2 !w-2 !border-none !bg-sepstrong" />
      <input
        value={label}
        onChange={(e) => updateNodeData(id, { label: e.target.value })}
        placeholder="Beschriftung…"
        className="nodrag w-full bg-transparent text-center text-xs font-semibold outline-none placeholder:text-label3"
      />
      <Handle type="source" position={Position.Bottom} className="!h-2 !w-2 !border-none !bg-sepstrong" />
    </div>
  );
}
