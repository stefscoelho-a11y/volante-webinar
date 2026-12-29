-- CreateTable
CREATE TABLE "limites_uso" (
    "chave" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "contagem" INTEGER NOT NULL,

    CONSTRAINT "limites_uso_pkey" PRIMARY KEY ("chave")
);

-- CreateIndex
CREATE INDEX "limites_uso_inicio_idx" ON "limites_uso"("inicio");

-- Bloqueia o acesso pela API publica do Supabase (o app usa conexao direta)
ALTER TABLE "limites_uso" ENABLE ROW LEVEL SECURITY;
