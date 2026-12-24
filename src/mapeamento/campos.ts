// Campos que o painel precisa (CLAUDE.md, seção 3). A pessoa liga cada um a uma coluna do arquivo.
export const FIELDS = [
  {
    key: "date",
    label: "Data",
    required: true,
    help: "Dia da venda (dd/mm/aaaa ou aaaa-mm-dd).",
  },
  {
    key: "value",
    label: "Valor",
    required: true,
    help: "Valor da venda. Todas as somas usam esta coluna.",
  },
  {
    key: "channel",
    label: "Canal",
    required: true,
    help: "Por onde a venda foi feita (loja, revenda...).",
  },
  {
    key: "order",
    label: "Pedido",
    required: false,
    help: "Número do pedido. Sem ele, cada linha conta como um pedido.",
  },
  {
    key: "type",
    label: "Tipo",
    required: false,
    help: "Venda ou locação, para separar as locações.",
  },
  {
    key: "segment",
    label: "Segmento",
    required: false,
    help: "B2C ou B2B, para a meta por segmento.",
  },
  {
    key: "status",
    label: "Status",
    required: false,
    help: "Situação do pedido, para tirar os cancelados das somas.",
  },
] as const;

export type FieldKey = (typeof FIELDS)[number]["key"];

// Índice da coluna no cabeçalho, ou null quando o campo não existe no arquivo.
export type Mapping = Record<FieldKey, number | null>;
