export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      games: {
        Row: {
          id: string;
          slug: string;
          title: string;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          title?: string;
          metadata?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          title?: string;
          metadata?: Json | null;
          created_at?: string;
        };
        Relationships: [];
      };
      scores: {
        Row: {
          id: number;
          game_id: string;
          user_id: string;
          score: number;
          seed: number | null;
          duration_ms: number | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          game_id: string;
          user_id: string;
          score: number;
          seed?: number | null;
          duration_ms?: number | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          game_id?: string;
          user_id?: string;
          score?: number;
          seed?: number | null;
          duration_ms?: number | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "scores_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "games";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scores_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
