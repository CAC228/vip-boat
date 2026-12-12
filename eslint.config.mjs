import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

export default [
  { ignores: [".next/**", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-properties": ["error", ...["$queryRaw", "$executeRaw", "$queryRawUnsafe", "$executeRawUnsafe"].map(property => ({
        property, message: "Используйте модели Prisma. Определения представлений храните в миграциях.",
      }))],
    },
  },
];
