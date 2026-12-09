import type { Database as GeneratedDatabase, Json } from './database.generated';

export type { GeneratedDatabase, Json };

/**
 * Giá trị JSON hợp lệ gửi qua PostgREST cho các tham số SQL `json` / `jsonb`.
 * Cho phép dùng các interface DTO TypeScript (không yêu cầu `[key: string]: Json`)
 * hoặc mảng typed trong codebase mà không cần ép kiểu `as unknown as Json`.
 */
export type RpcJsonArg =
  | Json
  | Record<string, unknown>
  | readonly unknown[]
  | object;

type RpcArgValue<V> = Json extends V ? RpcJsonArg : V;

type RequiredRpcKeys<T> = {
  [K in keyof T]-?: undefined extends T[K] ? never : K;
}[keyof T];

type OptionalRpcKeys<T> = {
  [K in keyof T]-?: undefined extends T[K] ? K : never;
}[keyof T];

type NormalizeRpcArgs<T> = [keyof T] extends [never]
  ? Record<PropertyKey, never>
  : {
      [K in RequiredRpcKeys<T>]: RpcArgValue<T[K]>;
    } & {
      [K in OptionalRpcKeys<T>]?: RpcArgValue<Exclude<T[K], undefined>> | null;
    };

type GeneratedFunctions = GeneratedDatabase['public']['Functions'];

export type TypedSupabaseFunctions = {
  [K in keyof GeneratedFunctions]: {
    Args: NormalizeRpcArgs<GeneratedFunctions[K]['Args']>;
    Returns: GeneratedFunctions[K]['Returns'];
  };
};

/**
 * Schema Supabase chuẩn hóa gắn cho `createClient<TypedSupabaseDatabase>()`.
 * - `Functions` (`.rpc(...)`): Kiểm tra nghiêm ngặt 100% tên hàm, tham số đầu vào,
 *   tính bắt buộc và kiểu trả về trực tiếp từ `src/types/database.generated.ts`.
 * - `Tables`: Tương thích với 400+ truy vấn `.from(...)` hiện hữu kể cả khi
 *   `database.generated.ts` được đồng bộ lại từ `supabase gen types typescript --local`.
 */
export type TypedSupabaseDatabase = {
  public: {
    Tables: Record<
      string,
      {
        Row: Record<string, any>;
        Insert: any;
        Update: any;
        Relationships: [];
      }
    >;
    Views: GeneratedDatabase['public']['Views'];
    Functions: TypedSupabaseFunctions;
    Enums: GeneratedDatabase['public']['Enums'];
    CompositeTypes: GeneratedDatabase['public']['CompositeTypes'];
  };
};

export type PublicRpcName = string & keyof TypedSupabaseFunctions;
export type PublicRpcArgs<Fn extends PublicRpcName> = TypedSupabaseFunctions[Fn]['Args'];
export type PublicRpcReturn<Fn extends PublicRpcName> = TypedSupabaseFunctions[Fn]['Returns'];
