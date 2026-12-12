import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

export default [
  { ignores: [".next/**", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: ["node:sqlite", "better-sqlite3"].map(name => ({
          name, message: "Читайте старый том через клиент Prisma из prisma/legacy/source.prisma.",
        })),
      }],
      "no-restricted-properties": ["error", ...["$queryRaw", "$executeRaw", "$queryRawUnsafe", "$executeRawUnsafe"].map(property => ({
        property, message: "Используйте модели Prisma. Определения представлений храните в миграциях.",
      }))],
    },
  },
  {
    files: ["src/lib/{postgres-migration,store,chat-store,chat-ticket,uploads}.ts"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: "CallExpression[callee.property.name=/^(query|prepare)$/]",
        message: "Для импорта и записи данных используйте модели Prisma.",
      }],
    },
  },
];
