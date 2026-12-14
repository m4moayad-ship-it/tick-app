// مولّد بواسطة pnpm db:types — لا تعدّله يدوياً.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      announcement_reads: {
        Row: {
          announcement_id: string;
          company_id: string;
          read_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          announcement_id: string;
          company_id: string;
          read_at?: string;
          user_id: string;
        };
        Update: {
          announcement_id?: string;
          company_id?: string;
          read_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'announcement_reads_company_id_announcement_id_fkey';
            columns: ['company_id', 'announcement_id'];
            isOneToOne: false;
            referencedRelation: 'announcements';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'announcement_reads_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      announcements: {
        Row: {
          archived_at: string | null;
          author_id: string | null;
          body: string;
          company_id: string;
          created_at: string;
          id: string;
          last_reminded_at: string | null;
          site_id: string | null;
          title: string;
          urgent: boolean;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          author_id?: string | null;
          body: string;
          company_id: string;
          created_at?: string;
          id?: string;
          last_reminded_at?: string | null;
          site_id?: string | null;
          title: string;
          urgent?: boolean;
        };
        Update: {
          archived_at?: string | null;
          author_id?: string | null;
          body?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
          last_reminded_at?: string | null;
          site_id?: string | null;
          title?: string;
          urgent?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'announcements_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'announcements_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'announcements_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      asset_reports: {
        Row: {
          actor_id: string | null;
          asset_id: string;
          at: string;
          company_id: string;
          id: number;
          kind: string;
          note: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          asset_id: string;
          at?: string;
          company_id: string;
          id?: never;
          kind: string;
          note?: string | null;
        };
        Update: {
          actor_id?: string | null;
          asset_id?: string;
          at?: string;
          company_id?: string;
          id?: never;
          kind?: string;
          note?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'asset_reports_company_id_asset_id_fkey';
            columns: ['company_id', 'asset_id'];
            isOneToOne: false;
            referencedRelation: 'assets';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      assets: {
        Row: {
          active: boolean;
          broken_note: string | null;
          calibration_due: string | null;
          code: string;
          company_id: string;
          condition: string;
          created_at: string;
          id: string;
          kind: string;
          last_clean_at: string | null;
          name: NonNullable<Json>;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          broken_note?: string | null;
          calibration_due?: string | null;
          code: string;
          company_id: string;
          condition?: string;
          created_at?: string;
          id?: string;
          kind: string;
          last_clean_at?: string | null;
          name: NonNullable<Json>;
          site_id: string;
        };
        Update: {
          active?: boolean;
          broken_note?: string | null;
          calibration_due?: string | null;
          code?: string;
          company_id?: string;
          condition?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          last_clean_at?: string | null;
          name?: NonNullable<Json>;
          site_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'assets_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'assets_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      attendance: {
        Row: {
          check_in_accuracy_m: number | null;
          check_in_at: string;
          check_in_distance_m: number | null;
          check_in_lat: number | null;
          check_in_lng: number | null;
          check_out_at: string | null;
          check_out_distance_m: number | null;
          check_out_lat: number | null;
          check_out_lng: number | null;
          company_id: string;
          early_minutes: number;
          flags: string[];
          id: string;
          late_minutes: number;
          review: string;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          selfie_path: string | null;
          selfie_purged_at: string | null;
          shift_id: string | null;
          simulated: boolean;
          site_id: string;
          source: string;
          user_id: string;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          check_in_accuracy_m?: number | null;
          check_in_at?: string;
          check_in_distance_m?: number | null;
          check_in_lat?: number | null;
          check_in_lng?: number | null;
          check_out_at?: string | null;
          check_out_distance_m?: number | null;
          check_out_lat?: number | null;
          check_out_lng?: number | null;
          company_id: string;
          early_minutes?: number;
          flags?: string[];
          id?: string;
          late_minutes?: number;
          review?: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          selfie_path?: string | null;
          selfie_purged_at?: string | null;
          shift_id?: string | null;
          simulated?: boolean;
          site_id: string;
          source?: string;
          user_id: string;
          verified_by?: string | null;
        };
        Update: {
          check_in_accuracy_m?: number | null;
          check_in_at?: string;
          check_in_distance_m?: number | null;
          check_in_lat?: number | null;
          check_in_lng?: number | null;
          check_out_at?: string | null;
          check_out_distance_m?: number | null;
          check_out_lat?: number | null;
          check_out_lng?: number | null;
          company_id?: string;
          early_minutes?: number;
          flags?: string[];
          id?: string;
          late_minutes?: number;
          review?: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          selfie_path?: string | null;
          selfie_purged_at?: string | null;
          shift_id?: string | null;
          simulated?: boolean;
          site_id?: string;
          source?: string;
          user_id?: string;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'attendance_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'attendance_shift_fk';
            columns: ['company_id', 'shift_id'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'attendance_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'attendance_verified_by_fkey';
            columns: ['verified_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      attendance_requests: {
        Row: {
          attendance_id: string | null;
          check_in_at: string | null;
          check_out_at: string | null;
          company_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          id: string;
          kind: string;
          reason: string;
          site_id: string;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          attendance_id?: string | null;
          check_in_at?: string | null;
          check_out_at?: string | null;
          company_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          id?: string;
          kind: string;
          reason: string;
          site_id: string;
          status?: string;
          user_id: string;
        };
        Update: {
          attendance_id?: string | null;
          check_in_at?: string | null;
          check_out_at?: string | null;
          company_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          id?: string;
          kind?: string;
          reason?: string;
          site_id?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'attendance_requests_company_id_attendance_id_fkey';
            columns: ['company_id', 'attendance_id'];
            isOneToOne: false;
            referencedRelation: 'attendance';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'attendance_requests_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'attendance_requests_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          at: string;
          company_id: string;
          diff: Json | null;
          entity: string;
          entity_id: string | null;
          hash: string;
          id: number;
          prev_hash: string | null;
          summary: Json | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          at?: string;
          company_id: string;
          diff?: Json | null;
          entity: string;
          entity_id?: string | null;
          hash: string;
          id?: never;
          prev_hash?: string | null;
          summary?: Json | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          at?: string;
          company_id?: string;
          diff?: Json | null;
          entity?: string;
          entity_id?: string | null;
          hash?: string;
          id?: never;
          prev_hash?: string | null;
          summary?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: 'audit_log_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      batches: {
        Row: {
          company_id: string;
          expires_on: string | null;
          id: string;
          item_id: string;
          location: string | null;
          lot: string | null;
          qty_on_hand: number;
          received_at: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          expires_on?: string | null;
          id?: string;
          item_id: string;
          location?: string | null;
          lot?: string | null;
          qty_on_hand?: number;
          received_at?: string;
          warehouse_id: string;
        };
        Update: {
          company_id?: string;
          expires_on?: string | null;
          id?: string;
          item_id?: string;
          location?: string | null;
          lot?: string | null;
          qty_on_hand?: number;
          received_at?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'batches_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'item_stock';
            referencedColumns: ['company_id', 'item_id'];
          },
          {
            foreignKeyName: 'batches_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'batches_company_id_warehouse_id_fkey';
            columns: ['company_id', 'warehouse_id'];
            isOneToOne: false;
            referencedRelation: 'warehouses';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      calendar_exceptions: {
        Row: {
          action: string;
          calendar_id: string;
          company_id: string;
          created_at: string;
          ends_on: string;
          from_time: string | null;
          hijri: Json | null;
          id: string;
          name: NonNullable<Json>;
          size_factor: number | null;
          starts_on: string;
          times: string[] | null;
          to_time: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          calendar_id: string;
          company_id: string;
          created_at?: string;
          ends_on: string;
          from_time?: string | null;
          hijri?: Json | null;
          id?: string;
          name: NonNullable<Json>;
          size_factor?: number | null;
          starts_on: string;
          times?: string[] | null;
          to_time?: string | null;
        };
        Update: {
          action?: string;
          calendar_id?: string;
          company_id?: string;
          created_at?: string;
          ends_on?: string;
          from_time?: string | null;
          hijri?: Json | null;
          id?: string;
          name?: NonNullable<Json>;
          size_factor?: number | null;
          starts_on?: string;
          times?: string[] | null;
          to_time?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'calendar_exceptions_company_id_calendar_id_fkey';
            columns: ['company_id', 'calendar_id'];
            isOneToOne: false;
            referencedRelation: 'calendars';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      calendars: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          kind: string;
          name: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          kind?: string;
          name: NonNullable<Json>;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          name?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'calendars_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      chain_stages: {
        Row: {
          chain_id: string;
          company_id: string;
          id: string;
          position: number;
          template_id: string;
        };
        ComputedFields: never;
        Insert: {
          chain_id: string;
          company_id: string;
          id?: string;
          position: number;
          template_id: string;
        };
        Update: {
          chain_id?: string;
          company_id?: string;
          id?: string;
          position?: number;
          template_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'chain_stages_company_id_chain_id_fkey';
            columns: ['company_id', 'chain_id'];
            isOneToOne: false;
            referencedRelation: 'chains';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'chain_stages_company_id_template_id_fkey';
            columns: ['company_id', 'template_id'];
            isOneToOne: false;
            referencedRelation: 'templates';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      chains: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: NonNullable<Json>;
          position: number;
          site_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: NonNullable<Json>;
          position?: number;
          site_id?: string | null;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: NonNullable<Json>;
          position?: number;
          site_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'chains_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'chains_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      companies: {
        Row: {
          business_type: string;
          created_at: string;
          created_by: string | null;
          data_access: string;
          id: string;
          is_demo: boolean;
          name: NonNullable<Json>;
          numerals: string;
          pack: string;
          seat_limit: number | null;
          setup_closed_at: string | null;
          status: string;
          timezone: string;
        };
        ComputedFields: never;
        Insert: {
          business_type?: string;
          created_at?: string;
          created_by?: string | null;
          data_access?: string;
          id?: string;
          is_demo?: boolean;
          name: NonNullable<Json>;
          numerals?: string;
          pack?: string;
          seat_limit?: number | null;
          setup_closed_at?: string | null;
          status?: string;
          timezone?: string;
        };
        Update: {
          business_type?: string;
          created_at?: string;
          created_by?: string | null;
          data_access?: string;
          id?: string;
          is_demo?: boolean;
          name?: NonNullable<Json>;
          numerals?: string;
          pack?: string;
          seat_limit?: number | null;
          setup_closed_at?: string | null;
          status?: string;
          timezone?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'companies_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      company_access_grants: {
        Row: {
          company_id: string;
          created_at: string;
          expires_at: string;
          granted_by: string | null;
          id: string;
          kind: string;
          revoked_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          expires_at: string;
          granted_by?: string | null;
          id?: string;
          kind?: string;
          revoked_at?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          expires_at?: string;
          granted_by?: string | null;
          id?: string;
          kind?: string;
          revoked_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'company_access_grants_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'company_access_grants_granted_by_fkey';
            columns: ['granted_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      company_contracts: {
        Row: {
          auto_suspend: boolean;
          company_id: string;
          contact_email: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          ends_on: string | null;
          grace_days: number;
          monthly_value: number | null;
          notes: string | null;
          starts_on: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          auto_suspend?: boolean;
          company_id: string;
          contact_email?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          ends_on?: string | null;
          grace_days?: number;
          monthly_value?: number | null;
          notes?: string | null;
          starts_on?: string | null;
          updated_at?: string;
        };
        Update: {
          auto_suspend?: boolean;
          company_id?: string;
          contact_email?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          ends_on?: string | null;
          grace_days?: number;
          monthly_value?: number | null;
          notes?: string | null;
          starts_on?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'company_contracts_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: true;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      company_retention: {
        Row: {
          company_id: string;
          selfie_days: number;
          updated_at: string;
          updated_by: string | null;
          voice_days: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          selfie_days?: number;
          updated_at?: string;
          updated_by?: string | null;
          voice_days?: number;
        };
        Update: {
          company_id?: string;
          selfie_days?: number;
          updated_at?: string;
          updated_by?: string | null;
          voice_days?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'company_retention_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: true;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      company_settings: {
        Row: {
          attendance: NonNullable<Json>;
          company_id: string;
          field: NonNullable<Json>;
          intro_template_id: string | null;
          logo_path: string | null;
          modules: NonNullable<Json>;
          setup_done: string[];
          terms: NonNullable<Json>;
          updated_at: string;
          welcome_note: Json | null;
          work_hours: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          attendance?: NonNullable<Json>;
          company_id: string;
          field?: NonNullable<Json>;
          intro_template_id?: string | null;
          logo_path?: string | null;
          modules?: NonNullable<Json>;
          setup_done?: string[];
          terms?: NonNullable<Json>;
          updated_at?: string;
          welcome_note?: Json | null;
          work_hours?: NonNullable<Json>;
        };
        Update: {
          attendance?: NonNullable<Json>;
          company_id?: string;
          field?: NonNullable<Json>;
          intro_template_id?: string | null;
          logo_path?: string | null;
          modules?: NonNullable<Json>;
          setup_done?: string[];
          terms?: NonNullable<Json>;
          updated_at?: string;
          welcome_note?: Json | null;
          work_hours?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'company_settings_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: true;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'company_settings_company_id_intro_template_id_fkey';
            columns: ['company_id', 'intro_template_id'];
            isOneToOne: false;
            referencedRelation: 'templates';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      consents: {
        Row: {
          granted: boolean;
          id: string;
          kind: string;
          policy_version: string;
          recorded_at: string;
          user_id: string;
          withdrawn_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          granted: boolean;
          id?: string;
          kind: string;
          policy_version?: string;
          recorded_at?: string;
          user_id: string;
          withdrawn_at?: string | null;
        };
        Update: {
          granted?: boolean;
          id?: string;
          kind?: string;
          policy_version?: string;
          recorded_at?: string;
          user_id?: string;
          withdrawn_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'consents_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      conversation_members: {
        Row: {
          company_id: string;
          conversation_id: string;
          created_at: string;
          last_delivered_at: string | null;
          last_read_at: string | null;
          muted_until: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          conversation_id: string;
          created_at?: string;
          last_delivered_at?: string | null;
          last_read_at?: string | null;
          muted_until?: string | null;
          user_id: string;
        };
        Update: {
          company_id?: string;
          conversation_id?: string;
          created_at?: string;
          last_delivered_at?: string | null;
          last_read_at?: string | null;
          muted_until?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'conversation_members_company_id_conversation_id_fkey';
            columns: ['company_id', 'conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'conversation_members_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      conversations: {
        Row: {
          company_id: string;
          created_at: string;
          department_id: string | null;
          direct_key: string | null;
          id: string;
          kind: string;
          last_message_at: string | null;
          site_id: string | null;
          task_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          department_id?: string | null;
          direct_key?: string | null;
          id?: string;
          kind: string;
          last_message_at?: string | null;
          site_id?: string | null;
          task_id?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          department_id?: string | null;
          direct_key?: string | null;
          id?: string;
          kind?: string;
          last_message_at?: string | null;
          site_id?: string | null;
          task_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'conversations_company_id_department_id_fkey';
            columns: ['company_id', 'department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'conversations_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversations_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'conversations_company_id_task_id_fkey';
            columns: ['company_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      cover_requests: {
        Row: {
          answered_at: string | null;
          company_id: string;
          created_at: string;
          day: string;
          id: string;
          note: string | null;
          point_id: string;
          requested_by: string;
          shift_id: string | null;
          site_id: string;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          company_id: string;
          created_at?: string;
          day: string;
          id?: string;
          note?: string | null;
          point_id: string;
          requested_by: string;
          shift_id?: string | null;
          site_id: string;
          status?: string;
          user_id: string;
        };
        Update: {
          answered_at?: string | null;
          company_id?: string;
          created_at?: string;
          day?: string;
          id?: string;
          note?: string | null;
          point_id?: string;
          requested_by?: string;
          shift_id?: string | null;
          site_id?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cover_requests_company_id_point_id_fkey';
            columns: ['company_id', 'point_id'];
            isOneToOne: false;
            referencedRelation: 'work_points';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'cover_requests_company_id_shift_id_fkey';
            columns: ['company_id', 'shift_id'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'cover_requests_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'cover_requests_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      custom_field_defs: {
        Row: {
          company_id: string;
          created_at: string;
          entity: string;
          id: string;
          key: string;
          label: NonNullable<Json>;
          options: NonNullable<Json>;
          reportable: boolean;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          entity: string;
          id?: string;
          key: string;
          label: NonNullable<Json>;
          options?: NonNullable<Json>;
          reportable?: boolean;
          type: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          entity?: string;
          id?: string;
          key?: string;
          label?: NonNullable<Json>;
          options?: NonNullable<Json>;
          reportable?: boolean;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'custom_field_defs_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      daily_reports: {
        Row: {
          company_id: string;
          created_at: string;
          day: string;
          summary: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          day: string;
          summary: NonNullable<Json>;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          day?: string;
          summary?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'daily_reports_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      departments: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          name: NonNullable<Json>;
          site_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          name: NonNullable<Json>;
          site_id?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: NonNullable<Json>;
          site_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'departments_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'departments_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      devices: {
        Row: {
          created_at: string;
          id: string;
          label: string;
          last_seen_at: string;
          revoked_at: string | null;
          session_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          label: string;
          last_seen_at?: string;
          revoked_at?: string | null;
          session_id?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          label?: string;
          last_seen_at?: string;
          revoked_at?: string | null;
          session_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'devices_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      document_alerts: {
        Row: {
          cleared_at: string | null;
          company_id: string;
          document_id: string;
          id: string;
          kind: string;
          raised_at: string;
        };
        ComputedFields: never;
        Insert: {
          cleared_at?: string | null;
          company_id: string;
          document_id: string;
          id?: string;
          kind: string;
          raised_at?: string;
        };
        Update: {
          cleared_at?: string | null;
          company_id?: string;
          document_id?: string;
          id?: string;
          kind?: string;
          raised_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'document_alerts_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'document_alerts_document_id_fkey';
            columns: ['document_id'];
            isOneToOne: false;
            referencedRelation: 'person_documents';
            referencedColumns: ['id'];
          },
        ];
      };
      document_types: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          name: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          name: NonNullable<Json>;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'document_types_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      escalations: {
        Row: {
          after_minutes: number;
          company_id: string;
          created_at: string;
          id: string;
          level: number;
          notify_role: string;
          reason: string;
          task_id: string;
        };
        ComputedFields: never;
        Insert: {
          after_minutes: number;
          company_id: string;
          created_at?: string;
          id?: string;
          level: number;
          notify_role: string;
          reason: string;
          task_id: string;
        };
        Update: {
          after_minutes?: number;
          company_id?: string;
          created_at?: string;
          id?: string;
          level?: number;
          notify_role?: string;
          reason?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'escalations_company_id_task_id_fkey';
            columns: ['company_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      inventory_alerts: {
        Row: {
          batch_id: string | null;
          cleared_at: string | null;
          company_id: string;
          id: string;
          item_id: string;
          kind: string;
          raised_at: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string | null;
          cleared_at?: string | null;
          company_id: string;
          id?: string;
          item_id: string;
          kind: string;
          raised_at?: string;
        };
        Update: {
          batch_id?: string | null;
          cleared_at?: string | null;
          company_id?: string;
          id?: string;
          item_id?: string;
          kind?: string;
          raised_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'inventory_alerts_company_id_batch_id_fkey';
            columns: ['company_id', 'batch_id'];
            isOneToOne: false;
            referencedRelation: 'batches';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'inventory_alerts_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'item_stock';
            referencedColumns: ['company_id', 'item_id'];
          },
          {
            foreignKeyName: 'inventory_alerts_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      invites: {
        Row: {
          code: string | null;
          company_id: string;
          created_at: string;
          created_by: string | null;
          email: string | null;
          expires_at: string;
          full_name: Json | null;
          id: string;
          kind: string;
          max_uses: number | null;
          phone: string | null;
          revoked_at: string | null;
          role_id: string;
          site_id: string;
          used_at: string | null;
          used_by: string | null;
          uses: number;
        };
        ComputedFields: never;
        Insert: {
          code?: string | null;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          expires_at?: string;
          full_name?: Json | null;
          id?: string;
          kind?: string;
          max_uses?: number | null;
          phone?: string | null;
          revoked_at?: string | null;
          role_id: string;
          site_id: string;
          used_at?: string | null;
          used_by?: string | null;
          uses?: number;
        };
        Update: {
          code?: string | null;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          expires_at?: string;
          full_name?: Json | null;
          id?: string;
          kind?: string;
          max_uses?: number | null;
          phone?: string | null;
          revoked_at?: string | null;
          role_id?: string;
          site_id?: string;
          used_at?: string | null;
          used_by?: string | null;
          uses?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'invites_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invites_company_id_role_id_fkey';
            columns: ['company_id', 'role_id'];
            isOneToOne: false;
            referencedRelation: 'roles';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'invites_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'invites_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invites_used_by_fkey';
            columns: ['used_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      item_categories: {
        Row: {
          company_id: string;
          created_at: string;
          icon: string;
          id: string;
          name: NonNullable<Json>;
          sort: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          icon?: string;
          id?: string;
          name: NonNullable<Json>;
          sort?: number;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          icon?: string;
          id?: string;
          name?: NonNullable<Json>;
          sort?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'item_categories_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      item_units: {
        Row: {
          company_id: string;
          factor: number;
          item_id: string;
          unit_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          factor: number;
          item_id: string;
          unit_id: string;
        };
        Update: {
          company_id?: string;
          factor?: number;
          item_id?: string;
          unit_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'item_units_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'item_stock';
            referencedColumns: ['company_id', 'item_id'];
          },
          {
            foreignKeyName: 'item_units_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'item_units_company_id_unit_id_fkey';
            columns: ['company_id', 'unit_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      items: {
        Row: {
          active: boolean;
          category_id: string | null;
          company_id: string;
          created_at: string;
          custom: NonNullable<Json>;
          expiry_alert_days: number;
          id: string;
          image_path: string | null;
          min_qty: number;
          name: NonNullable<Json>;
          sku: string | null;
          unit_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          category_id?: string | null;
          company_id: string;
          created_at?: string;
          custom?: NonNullable<Json>;
          expiry_alert_days?: number;
          id?: string;
          image_path?: string | null;
          min_qty?: number;
          name: NonNullable<Json>;
          sku?: string | null;
          unit_id: string;
        };
        Update: {
          active?: boolean;
          category_id?: string | null;
          company_id?: string;
          created_at?: string;
          custom?: NonNullable<Json>;
          expiry_alert_days?: number;
          id?: string;
          image_path?: string | null;
          min_qty?: number;
          name?: NonNullable<Json>;
          sku?: string | null;
          unit_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'items_company_id_category_id_fkey';
            columns: ['company_id', 'category_id'];
            isOneToOne: false;
            referencedRelation: 'item_categories';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'items_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'items_company_id_unit_id_fkey';
            columns: ['company_id', 'unit_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      join_attempts: {
        Row: {
          at: string;
          id: number;
          ok: boolean;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          id?: never;
          ok: boolean;
          user_id: string;
        };
        Update: {
          at?: string;
          id?: never;
          ok?: boolean;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'join_attempts_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      join_requests: {
        Row: {
          company_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          id: string;
          invite_id: string | null;
          membership_id: string | null;
          role_id: string;
          site_id: string;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          invite_id?: string | null;
          membership_id?: string | null;
          role_id: string;
          site_id: string;
          status?: string;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          invite_id?: string | null;
          membership_id?: string | null;
          role_id?: string;
          site_id?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'join_requests_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'join_requests_company_id_role_id_fkey';
            columns: ['company_id', 'role_id'];
            isOneToOne: false;
            referencedRelation: 'roles';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'join_requests_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'join_requests_decided_by_fkey';
            columns: ['decided_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'join_requests_invite_id_fkey';
            columns: ['invite_id'];
            isOneToOne: false;
            referencedRelation: 'invites';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'join_requests_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      kiosks: {
        Row: {
          company_id: string;
          created_at: string;
          created_by: string | null;
          fail_count: number;
          fail_window_at: string | null;
          id: string;
          last_seen_at: string | null;
          lat: number | null;
          lng: number | null;
          locked_until: string | null;
          name: string;
          revoked_at: string | null;
          site_id: string;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          fail_count?: number;
          fail_window_at?: string | null;
          id?: string;
          last_seen_at?: string | null;
          lat?: number | null;
          lng?: number | null;
          locked_until?: string | null;
          name: string;
          revoked_at?: string | null;
          site_id: string;
          token_hash: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          fail_count?: number;
          fail_window_at?: string | null;
          id?: string;
          last_seen_at?: string | null;
          lat?: number | null;
          lng?: number | null;
          locked_until?: string | null;
          name?: string;
          revoked_at?: string | null;
          site_id?: string;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'kiosks_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'kiosks_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      member_onboarding: {
        Row: {
          company_id: string;
          created_at: string;
          dismissed_at: string | null;
          intro_task_id: string | null;
          membership_id: string;
          met_supervisor_at: string | null;
          read_note_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          dismissed_at?: string | null;
          intro_task_id?: string | null;
          membership_id: string;
          met_supervisor_at?: string | null;
          read_note_at?: string | null;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          dismissed_at?: string | null;
          intro_task_id?: string | null;
          membership_id?: string;
          met_supervisor_at?: string | null;
          read_note_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'member_onboarding_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'member_onboarding_company_id_intro_task_id_fkey';
            columns: ['company_id', 'intro_task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'member_onboarding_company_id_membership_id_fkey';
            columns: ['company_id', 'membership_id'];
            isOneToOne: false;
            referencedRelation: 'memberships';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'member_onboarding_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      memberships: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          custom: NonNullable<Json>;
          department_id: string | null;
          id: string;
          removed_at: string | null;
          role_id: string;
          site_id: string;
          suspended_at: string | null;
          title: Json | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          custom?: NonNullable<Json>;
          department_id?: string | null;
          id?: string;
          removed_at?: string | null;
          role_id: string;
          site_id: string;
          suspended_at?: string | null;
          title?: Json | null;
          user_id: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          custom?: NonNullable<Json>;
          department_id?: string | null;
          id?: string;
          removed_at?: string | null;
          role_id?: string;
          site_id?: string;
          suspended_at?: string | null;
          title?: Json | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'memberships_company_id_department_id_fkey';
            columns: ['company_id', 'department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'memberships_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'memberships_company_id_role_id_fkey';
            columns: ['company_id', 'role_id'];
            isOneToOne: false;
            referencedRelation: 'roles';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'memberships_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'memberships_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      messages: {
        Row: {
          author_id: string | null;
          body: string | null;
          client_id: string | null;
          company_id: string;
          conversation_id: string;
          created_at: string;
          data: Json | null;
          event: string | null;
          id: number;
          kind: string;
          mentions: string[];
          photo_path: string | null;
          urgent: boolean;
          voice_path: string | null;
          voice_purged_at: string | null;
          voice_seconds: number | null;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          body?: string | null;
          client_id?: string | null;
          company_id: string;
          conversation_id: string;
          created_at?: string;
          data?: Json | null;
          event?: string | null;
          id?: never;
          kind: string;
          mentions?: string[];
          photo_path?: string | null;
          urgent?: boolean;
          voice_path?: string | null;
          voice_purged_at?: string | null;
          voice_seconds?: number | null;
        };
        Update: {
          author_id?: string | null;
          body?: string | null;
          client_id?: string | null;
          company_id?: string;
          conversation_id?: string;
          created_at?: string;
          data?: Json | null;
          event?: string | null;
          id?: never;
          kind?: string;
          mentions?: string[];
          photo_path?: string | null;
          urgent?: boolean;
          voice_path?: string | null;
          voice_purged_at?: string | null;
          voice_seconds?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'messages_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_company_id_conversation_id_fkey';
            columns: ['company_id', 'conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      notifications: {
        Row: {
          company_id: string;
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          kind: string;
          read_at: string | null;
          site_id: string | null;
          task_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          kind: string;
          read_at?: string | null;
          site_id?: string | null;
          task_id?: string | null;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          kind?: string;
          read_at?: string | null;
          site_id?: string | null;
          task_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'notifications_company_id_task_id_fkey';
            columns: ['company_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'notifications_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      operation_keys: {
        Row: {
          company_id: string;
          created_at: string;
          key: string;
          op: string;
          result: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          key: string;
          op: string;
          result: NonNullable<Json>;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          key?: string;
          op?: string;
          result?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'operation_keys_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      permissions: {
        Row: {
          key: string;
          label: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          label: NonNullable<Json>;
        };
        Update: {
          key?: string;
          label?: NonNullable<Json>;
        };
        Relationships: [];
      };
      person_documents: {
        Row: {
          company_id: string;
          created_at: string;
          doc_type_id: string | null;
          expires_at: string | null;
          file_path: string | null;
          id: string;
          type: NonNullable<Json>;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          doc_type_id?: string | null;
          expires_at?: string | null;
          file_path?: string | null;
          id?: string;
          type: NonNullable<Json>;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          doc_type_id?: string | null;
          expires_at?: string | null;
          file_path?: string | null;
          id?: string;
          type?: NonNullable<Json>;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'person_documents_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'person_documents_type_fk';
            columns: ['company_id', 'doc_type_id'];
            isOneToOne: false;
            referencedRelation: 'document_types';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'person_documents_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      platform_admins: {
        Row: {
          created_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'platform_admins_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      platform_announcements: {
        Row: {
          body: NonNullable<Json>;
          cancelled_at: string | null;
          created_at: string;
          created_by: string | null;
          ends_at: string;
          id: string;
          starts_at: string;
          tone: string;
        };
        ComputedFields: never;
        Insert: {
          body: NonNullable<Json>;
          cancelled_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          ends_at: string;
          id?: string;
          starts_at?: string;
          tone?: string;
        };
        Update: {
          body?: NonNullable<Json>;
          cancelled_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          ends_at?: string;
          id?: string;
          starts_at?: string;
          tone?: string;
        };
        Relationships: [];
      };
      platform_log: {
        Row: {
          action: string;
          actor_id: string | null;
          at: string;
          company_id: string | null;
          details: NonNullable<Json>;
          id: number;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          at?: string;
          company_id?: string | null;
          details?: NonNullable<Json>;
          id?: never;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          at?: string;
          company_id?: string | null;
          details?: NonNullable<Json>;
          id?: never;
        };
        Relationships: [];
      };
      platform_templates: {
        Row: {
          created_at: string;
          created_by: string | null;
          def: NonNullable<Json>;
          id: string;
          name: NonNullable<Json>;
          source_company: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          def: NonNullable<Json>;
          id?: string;
          name: NonNullable<Json>;
          source_company?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          def?: NonNullable<Json>;
          id?: string;
          name?: NonNullable<Json>;
          source_company?: string | null;
        };
        Relationships: [];
      };
      platform_visits: {
        Row: {
          company_id: string;
          created_at: string;
          emergency: boolean;
          expires_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          emergency?: boolean;
          expires_at: string;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          emergency?: boolean;
          expires_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'platform_visits_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'platform_visits_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'platform_admins';
            referencedColumns: ['user_id'];
          },
        ];
      };
      point_assignments: {
        Row: {
          company_id: string;
          created_at: string;
          created_by: string | null;
          day: string;
          id: string;
          kind: string;
          point_id: string;
          shift_id: string | null;
          site_id: string;
          temp_name: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          day: string;
          id?: string;
          kind?: string;
          point_id: string;
          shift_id?: string | null;
          site_id: string;
          temp_name?: string | null;
          user_id?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          day?: string;
          id?: string;
          kind?: string;
          point_id?: string;
          shift_id?: string | null;
          site_id?: string;
          temp_name?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'point_assignments_company_id_point_id_fkey';
            columns: ['company_id', 'point_id'];
            isOneToOne: false;
            referencedRelation: 'work_points';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'point_assignments_company_id_shift_id_fkey';
            columns: ['company_id', 'shift_id'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'point_assignments_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'point_assignments_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      precheck_runs: {
        Row: {
          company_id: string;
          day: string;
          ran_at: string;
          site_id: string;
          summary: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          day: string;
          ran_at?: string;
          site_id: string;
          summary: NonNullable<Json>;
        };
        Update: {
          company_id?: string;
          day?: string;
          ran_at?: string;
          site_id?: string;
          summary?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'precheck_runs_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      profile_private: {
        Row: {
          gender: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          gender?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          gender?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profile_private_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          full_name: NonNullable<Json>;
          id: string;
          job_title: string | null;
          locale: string;
          onboarded_at: string | null;
          phone: string | null;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          created_at?: string;
          full_name: NonNullable<Json>;
          id: string;
          job_title?: string | null;
          locale?: string;
          onboarded_at?: string | null;
          phone?: string | null;
        };
        Update: {
          avatar_path?: string | null;
          created_at?: string;
          full_name?: NonNullable<Json>;
          id?: string;
          job_title?: string | null;
          locale?: string;
          onboarded_at?: string | null;
          phone?: string | null;
        };
        Relationships: [];
      };
      push_outbox: {
        Row: {
          attempts: number;
          claimed_at: string | null;
          company_id: string;
          created_at: string;
          data: NonNullable<Json>;
          error: string | null;
          id: number;
          kind: string;
          sent_at: string | null;
          tag: string | null;
          urgent: boolean;
          url: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          claimed_at?: string | null;
          company_id: string;
          created_at?: string;
          data?: NonNullable<Json>;
          error?: string | null;
          id?: never;
          kind: string;
          sent_at?: string | null;
          tag?: string | null;
          urgent?: boolean;
          url: string;
          user_id: string;
        };
        Update: {
          attempts?: number;
          claimed_at?: string | null;
          company_id?: string;
          created_at?: string;
          data?: NonNullable<Json>;
          error?: string | null;
          id?: never;
          kind?: string;
          sent_at?: string | null;
          tag?: string | null;
          urgent?: boolean;
          url?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'push_outbox_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'push_outbox_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          last_used_at: string | null;
          p256dh: string;
          user_agent: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          last_used_at?: string | null;
          p256dh: string;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          last_used_at?: string | null;
          p256dh?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'push_subscriptions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      readiness_jobs: {
        Row: {
          queued_at: string;
          task_id: string;
        };
        ComputedFields: never;
        Insert: {
          queued_at?: string;
          task_id: string;
        };
        Update: {
          queued_at?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'readiness_jobs_task_id_fkey';
            columns: ['task_id'];
            isOneToOne: true;
            referencedRelation: 'tasks';
            referencedColumns: ['id'];
          },
        ];
      };
      reservations: {
        Row: {
          batch_id: string;
          company_id: string;
          created_at: string;
          id: string;
          qty: number;
          requirement_id: string;
          task_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id: string;
          company_id: string;
          created_at?: string;
          id?: string;
          qty: number;
          requirement_id: string;
          task_id: string;
        };
        Update: {
          batch_id?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
          qty?: number;
          requirement_id?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reservations_company_id_batch_id_fkey';
            columns: ['company_id', 'batch_id'];
            isOneToOne: false;
            referencedRelation: 'batches';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'reservations_company_id_requirement_id_fkey';
            columns: ['company_id', 'requirement_id'];
            isOneToOne: false;
            referencedRelation: 'task_requirements';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'reservations_company_id_task_id_fkey';
            columns: ['company_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      return_confirmations: {
        Row: {
          break_at: string;
          company_id: string;
          confirmed_by: string | null;
          decided_at: string | null;
          id: string;
          method: string;
          mode: string;
          requested_at: string;
          site_id: string;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          break_at: string;
          company_id: string;
          confirmed_by?: string | null;
          decided_at?: string | null;
          id?: string;
          method: string;
          mode: string;
          requested_at?: string;
          site_id: string;
          status?: string;
          user_id: string;
        };
        Update: {
          break_at?: string;
          company_id?: string;
          confirmed_by?: string | null;
          decided_at?: string | null;
          id?: string;
          method?: string;
          mode?: string;
          requested_at?: string;
          site_id?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'return_confirmations_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'return_confirmations_confirmed_by_fkey';
            columns: ['confirmed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'return_confirmations_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      role_permissions: {
        Row: {
          company_id: string;
          permission_key: string;
          role_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          permission_key: string;
          role_id: string;
        };
        Update: {
          company_id?: string;
          permission_key?: string;
          role_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'role_permissions_company_id_role_id_fkey';
            columns: ['company_id', 'role_id'];
            isOneToOne: false;
            referencedRelation: 'roles';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'role_permissions_permission_key_fkey';
            columns: ['permission_key'];
            isOneToOne: false;
            referencedRelation: 'permissions';
            referencedColumns: ['key'];
          },
        ];
      };
      roles: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          is_system: boolean;
          key: string;
          name: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          is_system?: boolean;
          key: string;
          name: NonNullable<Json>;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          is_system?: boolean;
          key?: string;
          name?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'roles_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      schedule_runs: {
        Row: {
          company_id: string;
          created_at: string;
          occurrence_at: string;
          outcome: string;
          reason: string | null;
          schedule_id: string;
          task_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          occurrence_at: string;
          outcome: string;
          reason?: string | null;
          schedule_id: string;
          task_id?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          occurrence_at?: string;
          outcome?: string;
          reason?: string | null;
          schedule_id?: string;
          task_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'schedule_runs_company_id_schedule_id_fkey';
            columns: ['company_id', 'schedule_id'];
            isOneToOne: false;
            referencedRelation: 'schedules';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      schedules: {
        Row: {
          active: boolean;
          assignee_id: string | null;
          assignee_role_id: string | null;
          assignment: string;
          calendar_ids: string[];
          company_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          paused: boolean;
          paused_until: string | null;
          priority: string;
          rrule: string;
          shift_id: string | null;
          site_id: string;
          size: number | null;
          starts_on: string;
          template_id: string;
          times: string[];
          title: Json | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          assignee_id?: string | null;
          assignee_role_id?: string | null;
          assignment: string;
          calendar_ids?: string[];
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          paused?: boolean;
          paused_until?: string | null;
          priority?: string;
          rrule: string;
          shift_id?: string | null;
          site_id: string;
          size?: number | null;
          starts_on: string;
          template_id: string;
          times: string[];
          title?: Json | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          assignee_id?: string | null;
          assignee_role_id?: string | null;
          assignment?: string;
          calendar_ids?: string[];
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          paused?: boolean;
          paused_until?: string | null;
          priority?: string;
          rrule?: string;
          shift_id?: string | null;
          site_id?: string;
          size?: number | null;
          starts_on?: string;
          template_id?: string;
          times?: string[];
          title?: Json | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'schedules_assignee_id_fkey';
            columns: ['assignee_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'schedules_company_id_assignee_role_id_fkey';
            columns: ['company_id', 'assignee_role_id'];
            isOneToOne: false;
            referencedRelation: 'roles';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'schedules_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'schedules_company_id_shift_id_fkey';
            columns: ['company_id', 'shift_id'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'schedules_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'schedules_company_id_template_id_fkey';
            columns: ['company_id', 'template_id'];
            isOneToOne: false;
            referencedRelation: 'templates';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      shift_handovers: {
        Row: {
          company_id: string;
          created_at: string;
          day: string;
          from_user: string;
          id: string;
          issues: string;
          pending: string;
          point_id: string;
          received_at: string | null;
          received_by: string | null;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          day: string;
          from_user: string;
          id?: string;
          issues?: string;
          pending?: string;
          point_id: string;
          received_at?: string | null;
          received_by?: string | null;
          site_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          day?: string;
          from_user?: string;
          id?: string;
          issues?: string;
          pending?: string;
          point_id?: string;
          received_at?: string | null;
          received_by?: string | null;
          site_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shift_handovers_company_id_point_id_fkey';
            columns: ['company_id', 'point_id'];
            isOneToOne: false;
            referencedRelation: 'work_points';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'shift_handovers_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'shift_handovers_from_user_fkey';
            columns: ['from_user'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shift_handovers_received_by_fkey';
            columns: ['received_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      shift_members: {
        Row: {
          company_id: string;
          created_at: string;
          shift_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          shift_id: string;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          shift_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shift_members_company_id_shift_id_fkey';
            columns: ['company_id', 'shift_id'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'shift_members_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      shifts: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          days: number[];
          ends: string;
          id: string;
          name: NonNullable<Json>;
          site_id: string;
          starts: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          days?: number[];
          ends: string;
          id?: string;
          name: NonNullable<Json>;
          site_id: string;
          starts: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          days?: number[];
          ends?: string;
          id?: string;
          name?: NonNullable<Json>;
          site_id?: string;
          starts?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shifts_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shifts_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      shortage_requests: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          item_id: string;
          ordered_at: string | null;
          qty: number;
          requirement_id: string;
          resolved_at: string | null;
          resolved_by: string | null;
          site_id: string;
          status: string;
          task_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          item_id: string;
          ordered_at?: string | null;
          qty: number;
          requirement_id: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          site_id: string;
          status?: string;
          task_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          item_id?: string;
          ordered_at?: string | null;
          qty?: number;
          requirement_id?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          site_id?: string;
          status?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shortage_requests_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'item_stock';
            referencedColumns: ['company_id', 'item_id'];
          },
          {
            foreignKeyName: 'shortage_requests_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'shortage_requests_company_id_requirement_id_fkey';
            columns: ['company_id', 'requirement_id'];
            isOneToOne: false;
            referencedRelation: 'task_requirements';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'shortage_requests_company_id_task_id_fkey';
            columns: ['company_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      sites: {
        Row: {
          active_from: string | null;
          active_to: string | null;
          boundary: unknown;
          company_id: string;
          created_at: string;
          custom: NonNullable<Json>;
          escalation: NonNullable<Json>;
          id: string;
          kind: string;
          lat: number | null;
          lng: number | null;
          name: NonNullable<Json>;
          precheck_at: string;
          radius_m: number;
        };
        ComputedFields: never;
        Insert: {
          active_from?: string | null;
          active_to?: string | null;
          boundary?: unknown;
          company_id: string;
          created_at?: string;
          custom?: NonNullable<Json>;
          escalation?: NonNullable<Json>;
          id?: string;
          kind?: string;
          lat?: number | null;
          lng?: number | null;
          name: NonNullable<Json>;
          precheck_at?: string;
          radius_m?: number;
        };
        Update: {
          active_from?: string | null;
          active_to?: string | null;
          boundary?: unknown;
          company_id?: string;
          created_at?: string;
          custom?: NonNullable<Json>;
          escalation?: NonNullable<Json>;
          id?: string;
          kind?: string;
          lat?: number | null;
          lng?: number | null;
          name?: NonNullable<Json>;
          precheck_at?: string;
          radius_m?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'sites_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      staff_requests: {
        Row: {
          company_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          from_day: string;
          from_time: string | null;
          id: string;
          kind: string;
          peer_answered_at: string | null;
          reason: string;
          site_id: string;
          status: string;
          swap_with: string | null;
          to_day: string;
          to_time: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          from_day: string;
          from_time?: string | null;
          id?: string;
          kind: string;
          peer_answered_at?: string | null;
          reason: string;
          site_id: string;
          status?: string;
          swap_with?: string | null;
          to_day: string;
          to_time?: string | null;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          from_day?: string;
          from_time?: string | null;
          id?: string;
          kind?: string;
          peer_answered_at?: string | null;
          reason?: string;
          site_id?: string;
          status?: string;
          swap_with?: string | null;
          to_day?: string;
          to_time?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_requests_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'staff_requests_swap_with_fkey';
            columns: ['swap_with'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'staff_requests_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      staff_status: {
        Row: {
          at: string;
          company_id: string;
          id: string;
          site_id: string;
          source: string;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          company_id: string;
          id?: string;
          site_id: string;
          source?: string;
          status: string;
          user_id: string;
        };
        Update: {
          at?: string;
          company_id?: string;
          id?: string;
          site_id?: string;
          source?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_status_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'staff_status_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      stock_movements: {
        Row: {
          actor_id: string | null;
          at: string;
          batch_id: string;
          company_id: string;
          entered_qty: number | null;
          entered_unit_id: string | null;
          id: number;
          item_id: string;
          kind: string;
          note: string | null;
          qty: number;
          reason: string | null;
          task_id: string | null;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          at?: string;
          batch_id: string;
          company_id: string;
          entered_qty?: number | null;
          entered_unit_id?: string | null;
          id?: never;
          item_id: string;
          kind: string;
          note?: string | null;
          qty: number;
          reason?: string | null;
          task_id?: string | null;
          warehouse_id: string;
        };
        Update: {
          actor_id?: string | null;
          at?: string;
          batch_id?: string;
          company_id?: string;
          entered_qty?: number | null;
          entered_unit_id?: string | null;
          id?: never;
          item_id?: string;
          kind?: string;
          note?: string | null;
          qty?: number;
          reason?: string | null;
          task_id?: string | null;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'stock_movements_company_id_batch_id_fkey';
            columns: ['company_id', 'batch_id'];
            isOneToOne: false;
            referencedRelation: 'batches';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'stock_movements_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'item_stock';
            referencedColumns: ['company_id', 'item_id'];
          },
          {
            foreignKeyName: 'stock_movements_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'stock_movements_company_id_warehouse_id_fkey';
            columns: ['company_id', 'warehouse_id'];
            isOneToOne: false;
            referencedRelation: 'warehouses';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      support_messages: {
        Row: {
          author_id: string | null;
          body: string;
          company_id: string;
          created_at: string;
          from_platform: boolean;
          id: string;
          request_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          body: string;
          company_id: string;
          created_at?: string;
          from_platform?: boolean;
          id?: string;
          request_id: string;
        };
        Update: {
          author_id?: string | null;
          body?: string;
          company_id?: string;
          created_at?: string;
          from_platform?: boolean;
          id?: string;
          request_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'support_messages_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'support_messages_company_id_request_id_fkey';
            columns: ['company_id', 'request_id'];
            isOneToOne: false;
            referencedRelation: 'support_requests';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      support_requests: {
        Row: {
          closed_at: string | null;
          company_id: string;
          created_at: string;
          created_by: string | null;
          grant_id: string | null;
          id: string;
          status: string;
          subject: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          grant_id?: string | null;
          id?: string;
          status?: string;
          subject: string;
          updated_at?: string;
        };
        Update: {
          closed_at?: string | null;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          grant_id?: string | null;
          id?: string;
          status?: string;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'support_requests_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'support_requests_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'support_requests_grant_id_fkey';
            columns: ['grant_id'];
            isOneToOne: false;
            referencedRelation: 'company_access_grants';
            referencedColumns: ['id'];
          },
        ];
      };
      task_comments: {
        Row: {
          author_id: string | null;
          body: string | null;
          client_id: string | null;
          company_id: string;
          created_at: string;
          delay_reason: string | null;
          id: number;
          mentions: string[];
          photo_path: string | null;
          step_position: number | null;
          task_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          body?: string | null;
          client_id?: string | null;
          company_id: string;
          created_at?: string;
          delay_reason?: string | null;
          id?: never;
          mentions?: string[];
          photo_path?: string | null;
          step_position?: number | null;
          task_id: string;
        };
        Update: {
          author_id?: string | null;
          body?: string | null;
          client_id?: string | null;
          company_id?: string;
          created_at?: string;
          delay_reason?: string | null;
          id?: never;
          mentions?: string[];
          photo_path?: string | null;
          step_position?: number | null;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'task_comments_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'task_comments_company_id_task_id_fkey';
            columns: ['company_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      task_counters: {
        Row: {
          company_id: string;
          last: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          last?: number;
        };
        Update: {
          company_id?: string;
          last?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'task_counters_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: true;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      task_events: {
        Row: {
          actor_id: string | null;
          at: string;
          company_id: string;
          data: Json | null;
          from_status: string | null;
          id: number;
          kind: string;
          note: string | null;
          reason: string | null;
          task_id: string;
          to_status: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          at?: string;
          company_id: string;
          data?: Json | null;
          from_status?: string | null;
          id?: never;
          kind: string;
          note?: string | null;
          reason?: string | null;
          task_id: string;
          to_status?: string | null;
        };
        Update: {
          actor_id?: string | null;
          at?: string;
          company_id?: string;
          data?: Json | null;
          from_status?: string | null;
          id?: never;
          kind?: string;
          note?: string | null;
          reason?: string | null;
          task_id?: string;
          to_status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'task_events_company_id_task_id_fkey';
            columns: ['company_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      task_photos: {
        Row: {
          accuracy_m: number | null;
          company_id: string;
          created_at: string;
          dhash: string;
          duplicate_of: string | null;
          id: string;
          lat: number | null;
          lng: number | null;
          path: string;
          purpose: string;
          sha256: string;
          step_position: number | null;
          taken_at: string;
          taken_by: string | null;
          task_id: string;
        };
        ComputedFields: never;
        Insert: {
          accuracy_m?: number | null;
          company_id: string;
          created_at?: string;
          dhash: string;
          duplicate_of?: string | null;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          path: string;
          purpose: string;
          sha256: string;
          step_position?: number | null;
          taken_at: string;
          taken_by?: string | null;
          task_id: string;
        };
        Update: {
          accuracy_m?: number | null;
          company_id?: string;
          created_at?: string;
          dhash?: string;
          duplicate_of?: string | null;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          path?: string;
          purpose?: string;
          sha256?: string;
          step_position?: number | null;
          taken_at?: string;
          taken_by?: string | null;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'task_photos_company_id_task_id_fkey';
            columns: ['company_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      task_requirements: {
        Row: {
          asset_id: string | null;
          asset_kind: string | null;
          asset_pinned: boolean;
          company_id: string;
          confirmed_at: string | null;
          confirmed_by: string | null;
          doc_type_id: string | null;
          id: string;
          item_id: string | null;
          kind: string;
          label: Json | null;
          permit_ref: string | null;
          permit_valid_until: string | null;
          photo_id: string | null;
          position: number;
          predecessor_task_id: string | null;
          qty: number | null;
          reason: string;
          shortage: number | null;
          state: string;
          task_id: string;
        };
        ComputedFields: never;
        Insert: {
          asset_id?: string | null;
          asset_kind?: string | null;
          asset_pinned?: boolean;
          company_id: string;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          doc_type_id?: string | null;
          id?: string;
          item_id?: string | null;
          kind: string;
          label?: Json | null;
          permit_ref?: string | null;
          permit_valid_until?: string | null;
          photo_id?: string | null;
          position?: number;
          predecessor_task_id?: string | null;
          qty?: number | null;
          reason?: string;
          shortage?: number | null;
          state?: string;
          task_id: string;
        };
        Update: {
          asset_id?: string | null;
          asset_kind?: string | null;
          asset_pinned?: boolean;
          company_id?: string;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          doc_type_id?: string | null;
          id?: string;
          item_id?: string | null;
          kind?: string;
          label?: Json | null;
          permit_ref?: string | null;
          permit_valid_until?: string | null;
          photo_id?: string | null;
          position?: number;
          predecessor_task_id?: string | null;
          qty?: number | null;
          reason?: string;
          shortage?: number | null;
          state?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'task_requirements_asset_fk';
            columns: ['company_id', 'asset_id'];
            isOneToOne: false;
            referencedRelation: 'assets';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'task_requirements_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'item_stock';
            referencedColumns: ['company_id', 'item_id'];
          },
          {
            foreignKeyName: 'task_requirements_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'task_requirements_company_id_predecessor_task_id_fkey';
            columns: ['company_id', 'predecessor_task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'task_requirements_company_id_task_id_fkey';
            columns: ['company_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'task_requirements_doc_fk';
            columns: ['company_id', 'doc_type_id'];
            isOneToOne: false;
            referencedRelation: 'document_types';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      task_steps: {
        Row: {
          company_id: string;
          done_at: string | null;
          done_by: string | null;
          expected_minutes: number;
          form: NonNullable<Json>;
          id: string;
          instructions: Json | null;
          media: NonNullable<Json>;
          media_icon: string | null;
          needs_photo: boolean;
          out_of_range: string[];
          photo_hint: Json | null;
          photo_id: string | null;
          position: number;
          status: string;
          task_id: string;
          title: NonNullable<Json>;
          values: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          done_at?: string | null;
          done_by?: string | null;
          expected_minutes?: number;
          form?: NonNullable<Json>;
          id?: string;
          instructions?: Json | null;
          media?: NonNullable<Json>;
          media_icon?: string | null;
          needs_photo?: boolean;
          out_of_range?: string[];
          photo_hint?: Json | null;
          photo_id?: string | null;
          position: number;
          status?: string;
          task_id: string;
          title: NonNullable<Json>;
          values?: NonNullable<Json>;
        };
        Update: {
          company_id?: string;
          done_at?: string | null;
          done_by?: string | null;
          expected_minutes?: number;
          form?: NonNullable<Json>;
          id?: string;
          instructions?: Json | null;
          media?: NonNullable<Json>;
          media_icon?: string | null;
          needs_photo?: boolean;
          out_of_range?: string[];
          photo_hint?: Json | null;
          photo_id?: string | null;
          position?: number;
          status?: string;
          task_id?: string;
          title?: NonNullable<Json>;
          values?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'task_steps_company_id_task_id_fkey';
            columns: ['company_id', 'task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      task_transitions: {
        Row: {
          actors: string[];
          from_status: string;
          requires_reason: boolean;
          to_status: string;
        };
        ComputedFields: never;
        Insert: {
          actors: string[];
          from_status: string;
          requires_reason?: boolean;
          to_status: string;
        };
        Update: {
          actors?: string[];
          from_status?: string;
          requires_reason?: boolean;
          to_status?: string;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          approval_chain: string[];
          approval_level: number;
          assignee_id: string | null;
          assignee_role_id: string | null;
          assignee_shift_id: string | null;
          cancelled_at: string | null;
          code: string;
          company_id: string;
          completed_at: string | null;
          created_at: string;
          created_by: string | null;
          department_id: string | null;
          due_at: string;
          expected_minutes: number;
          flagged: boolean;
          forecast: string | null;
          id: string;
          needs_final_photo: boolean;
          occurrence_at: string | null;
          override_at: string | null;
          override_by: string | null;
          override_note: string | null;
          override_reason: string | null;
          priority: string;
          schedule_id: string | null;
          site_id: string;
          size: number;
          started_at: string | null;
          status: string;
          status_since: string;
          submitted_at: string | null;
          template_version_id: string;
          title: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          approval_chain?: string[];
          approval_level?: number;
          assignee_id?: string | null;
          assignee_role_id?: string | null;
          assignee_shift_id?: string | null;
          cancelled_at?: string | null;
          code: string;
          company_id: string;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          department_id?: string | null;
          due_at: string;
          expected_minutes: number;
          flagged?: boolean;
          forecast?: string | null;
          id?: string;
          needs_final_photo?: boolean;
          occurrence_at?: string | null;
          override_at?: string | null;
          override_by?: string | null;
          override_note?: string | null;
          override_reason?: string | null;
          priority?: string;
          schedule_id?: string | null;
          site_id: string;
          size: number;
          started_at?: string | null;
          status?: string;
          status_since?: string;
          submitted_at?: string | null;
          template_version_id: string;
          title: NonNullable<Json>;
        };
        Update: {
          approval_chain?: string[];
          approval_level?: number;
          assignee_id?: string | null;
          assignee_role_id?: string | null;
          assignee_shift_id?: string | null;
          cancelled_at?: string | null;
          code?: string;
          company_id?: string;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          department_id?: string | null;
          due_at?: string;
          expected_minutes?: number;
          flagged?: boolean;
          forecast?: string | null;
          id?: string;
          needs_final_photo?: boolean;
          occurrence_at?: string | null;
          override_at?: string | null;
          override_by?: string | null;
          override_note?: string | null;
          override_reason?: string | null;
          priority?: string;
          schedule_id?: string | null;
          site_id?: string;
          size?: number;
          started_at?: string | null;
          status?: string;
          status_since?: string;
          submitted_at?: string | null;
          template_version_id?: string;
          title?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'tasks_assignee_id_fkey';
            columns: ['assignee_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tasks_company_id_assignee_role_id_fkey';
            columns: ['company_id', 'assignee_role_id'];
            isOneToOne: false;
            referencedRelation: 'roles';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'tasks_company_id_department_id_fkey';
            columns: ['company_id', 'department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'tasks_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'tasks_company_id_template_version_id_fkey';
            columns: ['company_id', 'template_version_id'];
            isOneToOne: false;
            referencedRelation: 'template_versions';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'tasks_schedule_fk';
            columns: ['company_id', 'schedule_id'];
            isOneToOne: false;
            referencedRelation: 'schedules';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'tasks_shift_fk';
            columns: ['company_id', 'assignee_shift_id'];
            isOneToOne: false;
            referencedRelation: 'shifts';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      template_requirements: {
        Row: {
          asset_id: string | null;
          asset_kind: string | null;
          company_id: string;
          doc_type_id: string | null;
          id: string;
          item_id: string | null;
          kind: string;
          label: Json | null;
          position: number;
          predecessor_template_id: string | null;
          qty_per_size: number | null;
          unit_id: string | null;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          asset_id?: string | null;
          asset_kind?: string | null;
          company_id: string;
          doc_type_id?: string | null;
          id?: string;
          item_id?: string | null;
          kind: string;
          label?: Json | null;
          position?: number;
          predecessor_template_id?: string | null;
          qty_per_size?: number | null;
          unit_id?: string | null;
          version_id: string;
        };
        Update: {
          asset_id?: string | null;
          asset_kind?: string | null;
          company_id?: string;
          doc_type_id?: string | null;
          id?: string;
          item_id?: string | null;
          kind?: string;
          label?: Json | null;
          position?: number;
          predecessor_template_id?: string | null;
          qty_per_size?: number | null;
          unit_id?: string | null;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'template_requirements_asset_fk';
            columns: ['company_id', 'asset_id'];
            isOneToOne: false;
            referencedRelation: 'assets';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'template_requirements_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'item_stock';
            referencedColumns: ['company_id', 'item_id'];
          },
          {
            foreignKeyName: 'template_requirements_company_id_item_id_fkey';
            columns: ['company_id', 'item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'template_requirements_company_id_predecessor_template_id_fkey';
            columns: ['company_id', 'predecessor_template_id'];
            isOneToOne: false;
            referencedRelation: 'templates';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'template_requirements_company_id_unit_id_fkey';
            columns: ['company_id', 'unit_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'template_requirements_company_id_version_id_fkey';
            columns: ['company_id', 'version_id'];
            isOneToOne: false;
            referencedRelation: 'template_versions';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'template_requirements_doc_fk';
            columns: ['company_id', 'doc_type_id'];
            isOneToOne: false;
            referencedRelation: 'document_types';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      template_steps: {
        Row: {
          company_id: string;
          expected_minutes: number;
          form: NonNullable<Json>;
          id: string;
          instructions: Json | null;
          media: NonNullable<Json>;
          media_icon: string | null;
          needs_photo: boolean;
          photo_hint: Json | null;
          position: number;
          title: NonNullable<Json>;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          expected_minutes?: number;
          form?: NonNullable<Json>;
          id?: string;
          instructions?: Json | null;
          media?: NonNullable<Json>;
          media_icon?: string | null;
          needs_photo?: boolean;
          photo_hint?: Json | null;
          position: number;
          title: NonNullable<Json>;
          version_id: string;
        };
        Update: {
          company_id?: string;
          expected_minutes?: number;
          form?: NonNullable<Json>;
          id?: string;
          instructions?: Json | null;
          media?: NonNullable<Json>;
          media_icon?: string | null;
          needs_photo?: boolean;
          photo_hint?: Json | null;
          position?: number;
          title?: NonNullable<Json>;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'template_steps_company_id_version_id_fkey';
            columns: ['company_id', 'version_id'];
            isOneToOne: false;
            referencedRelation: 'template_versions';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      template_versions: {
        Row: {
          approval_chain: string[];
          company_id: string;
          created_at: string;
          default_size: number;
          expected_minutes: number;
          id: string;
          needs_final_photo: boolean;
          note: Json | null;
          published_at: string | null;
          published_by: string | null;
          size_unit: NonNullable<Json>;
          status: string;
          template_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          approval_chain?: string[];
          company_id: string;
          created_at?: string;
          default_size?: number;
          expected_minutes?: number;
          id?: string;
          needs_final_photo?: boolean;
          note?: Json | null;
          published_at?: string | null;
          published_by?: string | null;
          size_unit?: NonNullable<Json>;
          status?: string;
          template_id: string;
          version: number;
        };
        Update: {
          approval_chain?: string[];
          company_id?: string;
          created_at?: string;
          default_size?: number;
          expected_minutes?: number;
          id?: string;
          needs_final_photo?: boolean;
          note?: Json | null;
          published_at?: string | null;
          published_by?: string | null;
          size_unit?: NonNullable<Json>;
          status?: string;
          template_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'template_versions_company_id_template_id_fkey';
            columns: ['company_id', 'template_id'];
            isOneToOne: false;
            referencedRelation: 'templates';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      templates: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          department_id: string | null;
          id: string;
          name: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          department_id?: string | null;
          id?: string;
          name: NonNullable<Json>;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          department_id?: string | null;
          id?: string;
          name?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'templates_company_id_department_id_fkey';
            columns: ['company_id', 'department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['company_id', 'id'];
          },
          {
            foreignKeyName: 'templates_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      units: {
        Row: {
          code: string;
          company_id: string;
          created_at: string;
          dimension: string;
          id: string;
          name: NonNullable<Json>;
          to_base: number;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          company_id: string;
          created_at?: string;
          dimension: string;
          id?: string;
          name: NonNullable<Json>;
          to_base: number;
        };
        Update: {
          code?: string;
          company_id?: string;
          created_at?: string;
          dimension?: string;
          id?: string;
          name?: NonNullable<Json>;
          to_base?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'units_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      user_preferences: {
        Row: {
          active_membership_id: string | null;
          font_scale: number;
          high_contrast: boolean;
          notify: NonNullable<Json>;
          theme: string;
          updated_at: string;
          urgent_sound: boolean;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          active_membership_id?: string | null;
          font_scale?: number;
          high_contrast?: boolean;
          notify?: NonNullable<Json>;
          theme?: string;
          updated_at?: string;
          urgent_sound?: boolean;
          user_id: string;
        };
        Update: {
          active_membership_id?: string | null;
          font_scale?: number;
          high_contrast?: boolean;
          notify?: NonNullable<Json>;
          theme?: string;
          updated_at?: string;
          urgent_sound?: boolean;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'user_preferences_active_membership_id_fkey';
            columns: ['active_membership_id'];
            isOneToOne: false;
            referencedRelation: 'memberships';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_preferences_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      warehouses: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          feeds_readiness: boolean;
          id: string;
          name: NonNullable<Json>;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          feeds_readiness?: boolean;
          id?: string;
          name: NonNullable<Json>;
          site_id: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          feeds_readiness?: boolean;
          id?: string;
          name?: NonNullable<Json>;
          site_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'warehouses_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'warehouses_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
      work_points: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          id: string;
          lat: number | null;
          lng: number | null;
          min_staff: number;
          name: NonNullable<Json>;
          position: number;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          min_staff?: number;
          name: NonNullable<Json>;
          position?: number;
          site_id: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          min_staff?: number;
          name?: NonNullable<Json>;
          position?: number;
          site_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'work_points_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'work_points_company_id_site_id_fkey';
            columns: ['company_id', 'site_id'];
            isOneToOne: false;
            referencedRelation: 'sites';
            referencedColumns: ['company_id', 'id'];
          },
        ];
      };
    };
    Views: {
      item_stock: {
        Row: {
          batch_count: number | null;
          company_id: string;
          expired_qty: number | null;
          has_expired: boolean | null;
          item_id: string;
          near_expiry: boolean | null;
          next_expiry: string | null;
          on_hand: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'items_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Functions: {
      access_grant: { Args: { p_hours: number }; Returns: string };
      access_revoke: { Args: Record<PropertyKey, never>; Returns: undefined };
      account_delete: { Args: { p_confirm: string }; Returns: undefined };
      announcement_ack: { Args: { p_id: string }; Returns: string };
      announcement_archive: { Args: { p_id: string }; Returns: undefined };
      announcement_post: {
        Args: { p_body: string; p_site?: string; p_title: string; p_urgent?: boolean };
        Returns: string;
      };
      announcement_remind: { Args: { p_id: string }; Returns: number };
      announcement_status: {
        Args: { p_id: string };
        Returns: {
          full_name: unknown;
          read_at: string;
          role_key: string;
          site_id: string;
          user_id: string;
        }[];
      };
      announcements_admin: {
        Args: { p_archived?: boolean };
        Returns: {
          archived_at: string;
          audience: number;
          author_id: string;
          body: string;
          created_at: string;
          id: string;
          last_reminded_at: string;
          reads: number;
          site_id: string;
          title: string;
          urgent: boolean;
        }[];
      };
      announcements_feed: {
        Args: Record<PropertyKey, never>;
        Returns: {
          author_id: string;
          body: string;
          created_at: string;
          id: string;
          read_at: string;
          site_id: string;
          title: string;
          urgent: boolean;
        }[];
      };
      asset_report: {
        Args: { p_asset: string; p_calibration_due?: string; p_kind: string; p_note?: string };
        Returns: undefined;
      };
      attendance_check_in: {
        Args: {
          p_accuracy?: number;
          p_lat: number;
          p_lng: number;
          p_position_age_s?: number;
          p_selfie_path?: string;
          p_simulated?: boolean;
        };
        Returns: Json;
      };
      attendance_check_in_qr: {
        Args: {
          p_accuracy?: number;
          p_lat?: number;
          p_lng?: number;
          p_position_age_s?: number;
          p_token: string;
        };
        Returns: Json;
      };
      attendance_check_out: { Args: { p_lat?: number; p_lng?: number }; Returns: Json };
      attendance_day: { Args: { p_day: string; p_site: string }; Returns: Json };
      attendance_decide: {
        Args: { p_approve: boolean; p_note?: string; p_request: string };
        Returns: undefined;
      };
      attendance_qr_issue: { Args: { p_site: string }; Returns: Json };
      attendance_request: {
        Args: {
          p_attendance?: string;
          p_check_in_at?: string;
          p_check_out_at?: string;
          p_kind: string;
          p_reason?: string;
        };
        Returns: string;
      };
      attendance_review: {
        Args: { p_approve: boolean; p_attendance: string; p_note?: string };
        Returns: undefined;
      };
      audit_chain_break: { Args: Record<PropertyKey, never>; Returns: number };
      chain_archive: { Args: { p_chain: string }; Returns: undefined };
      chain_save: {
        Args: { p_chain: string; p_name: Json; p_site: string; p_templates: string[] };
        Returns: string;
      };
      chain_today: { Args: { p_site?: string }; Returns: Json };
      chat_direct: { Args: { p_user: string }; Returns: string };
      chat_inbox: {
        Args: Record<PropertyKey, never>;
        Returns: {
          conversation_id: string;
          department_id: string;
          kind: string;
          last_message: Json;
          last_message_at: string;
          muted_until: string;
          other_user: string;
          site_id: string;
          task_id: string;
          unread: number;
        }[];
      };
      chat_mark_delivered: { Args: Record<PropertyKey, never>; Returns: number };
      chat_mark_read: { Args: { p_conversation: string }; Returns: undefined };
      chat_mute: { Args: { p_conversation: string; p_until: string }; Returns: undefined };
      chat_receipts: {
        Args: { p_conversation: string };
        Returns: {
          last_delivered_at: string;
          last_read_at: string;
          user_id: string;
        }[];
      };
      chat_send: {
        Args: {
          p_body?: string;
          p_client_id?: string;
          p_conversation: string;
          p_mentions?: string[];
          p_photo_path?: string;
          p_urgent?: boolean;
        };
        Returns: number;
      };
      chat_send_voice: {
        Args: {
          p_client_id?: string;
          p_conversation: string;
          p_seconds: number;
          p_voice_path: string;
        };
        Returns: number;
      };
      chat_task_conversation: { Args: { p_task: string }; Returns: string };
      company_access_state: { Args: Record<PropertyKey, never>; Returns: Json };
      company_join_requests: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          email: string;
          full_name: Json;
          id: string;
          job_title: string;
          phone: string;
          role_id: string;
          role_name: Json;
          site_id: string;
          site_name: Json;
          user_id: string;
        }[];
      };
      company_seats: { Args: Record<PropertyKey, never>; Returns: Json };
      company_set_data_access: { Args: { p_mode: string }; Returns: undefined };
      cover_answer: { Args: { p_accept: boolean; p_id: string }; Returns: undefined };
      cover_cancel: { Args: { p_id: string }; Returns: undefined };
      cover_request: {
        Args: { p_note?: string; p_point: string; p_shift?: string; p_user: string };
        Returns: string;
      };
      create_company: {
        Args: {
          p_business_type: string;
          p_name: string;
          p_pack?: string;
          p_seat_limit?: number;
          p_sites: Json;
          p_welcome?: string;
          p_work_hours: Json;
        };
        Returns: string;
      };
      current_announcement: { Args: Record<PropertyKey, never>; Returns: Json };
      custom_access_token_hook: { Args: { event: Json }; Returns: Json };
      daily_report: { Args: { p_day: string }; Returns: Json };
      daily_report_days: { Args: { p_limit?: number }; Returns: Json };
      demo_person_user: {
        Args: { p_person: string };
        Returns: {
          email: string;
          id: string;
        }[];
      };
      demo_reset: { Args: { p_force?: boolean }; Returns: Json };
      ensure_my_profile: { Args: { p_locale?: string }; Returns: boolean };
      field_assign: {
        Args: {
          p_day: string;
          p_kind?: string;
          p_point: string;
          p_shift?: string;
          p_temp_name?: string;
          p_user?: string;
        };
        Returns: string;
      };
      field_board: { Args: { p_day?: string; p_site: string }; Returns: Json };
      field_copy_day: { Args: { p_from: string; p_site: string; p_to: string }; Returns: number };
      field_map: { Args: { p_day?: string; p_site: string }; Returns: Json };
      field_my_day: { Args: Record<PropertyKey, never>; Returns: Json };
      field_settings_set: {
        Args: {
          p_break_enabled: boolean;
          p_break_minutes: number;
          p_confirm_by: string;
          p_return_confirm: string;
        };
        Returns: undefined;
      };
      field_status_set: { Args: { p_status: string }; Returns: Json };
      field_unassign: { Args: { p_id: string }; Returns: undefined };
      first_day_mark: { Args: { p_item: string }; Returns: undefined };
      handover_leave: {
        Args: { p_issues: string; p_pending: string; p_point: string };
        Returns: string;
      };
      handover_receive: { Args: { p_id: string }; Returns: undefined };
      health_beat: { Args: { p_error?: string; p_job: string; p_ok: boolean }; Returns: undefined };
      i_am_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      i_can: { Args: { perm: string }; Returns: boolean };
      i_have_password: { Args: Record<PropertyKey, never>; Returns: boolean };
      inv_adjust: {
        Args: {
          p_batch: string;
          p_counted: number;
          p_key?: string;
          p_note?: string;
          p_reason: string;
        };
        Returns: Json;
      };
      inv_damage: {
        Args: {
          p_batch: string;
          p_key?: string;
          p_note?: string;
          p_qty: number;
          p_reason: string;
          p_unit?: string;
        };
        Returns: Json;
      };
      inv_fefo_plan: {
        Args: { p_item: string; p_qty: number; p_unit?: string; p_warehouse: string };
        Returns: {
          available: number;
          batch_id: string;
          expires_on: string;
          location: string;
          take: number;
        }[];
      };
      inv_issue: {
        Args: {
          p_batch?: string;
          p_item: string;
          p_key?: string;
          p_note?: string;
          p_qty: number;
          p_unit?: string;
          p_warehouse: string;
        };
        Returns: Json;
      };
      inv_receive: {
        Args: {
          p_expires_on?: string;
          p_item: string;
          p_key?: string;
          p_location?: string;
          p_lot?: string;
          p_note?: string;
          p_qty: number;
          p_unit?: string;
          p_warehouse: string;
        };
        Returns: Json;
      };
      inv_transfer: {
        Args: {
          p_from: string;
          p_item: string;
          p_key?: string;
          p_location?: string;
          p_note?: string;
          p_qty: number;
          p_to: string;
          p_unit?: string;
        };
        Returns: Json;
      };
      invite_create_personal: {
        Args: {
          p_days?: number;
          p_email: string;
          p_name?: string;
          p_phone?: string;
          p_role: string;
          p_site: string;
        };
        Returns: string;
      };
      invite_create_team: {
        Args: { p_days?: number; p_max_uses: number; p_role: string; p_site: string };
        Returns: string;
      };
      invite_lookup: { Args: { p_code: string }; Returns: Json };
      invite_revoke: { Args: { p_invite: string }; Returns: undefined };
      join_request_cancel: { Args: { p_request: string }; Returns: undefined };
      join_request_decide: {
        Args: { p_approve: boolean; p_request: string; p_role?: string };
        Returns: string;
      };
      join_with_code: { Args: { p_code: string }; Returns: Json };
      kiosk_act: { Args: { p_action: string; p_session: string; p_token: string }; Returns: Json };
      kiosk_close: { Args: { p_session: string; p_token: string }; Returns: undefined };
      kiosk_create: {
        Args: { p_lat?: number; p_lng?: number; p_name: string; p_site: string };
        Returns: Json;
      };
      kiosk_open: { Args: { p_pin: string; p_token: string; p_user: string }; Returns: Json };
      kiosk_revoke: { Args: { p_id: string }; Returns: undefined };
      kiosk_roster: { Args: { p_token: string }; Returns: Json };
      mfa_recovery_use: { Args: { p_code: string }; Returns: Json };
      my_first_day: { Args: Record<PropertyKey, never>; Returns: Json };
      my_join_requests: {
        Args: Record<PropertyKey, never>;
        Returns: {
          company_name: Json;
          created_at: string;
          decided_at: string;
          id: string;
          site_name: Json;
          status: string;
        }[];
      };
      my_performance: { Args: { p_days?: number }; Returns: Json };
      my_suspended_companies: {
        Args: Record<PropertyKey, never>;
        Returns: {
          company_name: Json;
        }[];
      };
      notifications_mark_read: { Args: { p_ids?: string[] }; Returns: number };
      offline_apply: {
        Args: { p_args?: Json; p_client_at?: string; p_key: string; p_op: string };
        Returns: Json;
      };
      ops_snapshot: { Args: { p_site?: string }; Returns: Json };
      pin_reset_for: { Args: { p_pin?: string; p_user: string }; Returns: undefined };
      pin_set: { Args: { p_pin: string }; Returns: undefined };
      pin_status: { Args: { p_site: string }; Returns: Json };
      platform_announcement_cancel: { Args: { p_id: string }; Returns: undefined };
      platform_announcement_save: {
        Args: { p_body: string; p_ends: string; p_starts: string; p_tone: string };
        Returns: string;
      };
      platform_companies: {
        Args: Record<PropertyKey, never>;
        Returns: {
          access_until: string;
          active_7d: number;
          auto_suspend: boolean;
          business_type: string;
          contract_ends: string;
          contract_starts: string;
          created_at: string;
          data_access: string;
          done_today: number;
          id: string;
          last_activity: string;
          late: number;
          managers: number;
          name: Json;
          open_support: number;
          seat_limit: number;
          seats_used: number;
          status: string;
          tasks_today: number;
        }[];
      };
      platform_company: { Args: { p_company: string }; Returns: Json };
      platform_company_templates: {
        Args: { p_company: string };
        Returns: {
          id: string;
          name: Json;
          steps: number;
        }[];
      };
      platform_contract_save: {
        Args: {
          p_auto_suspend?: boolean;
          p_company: string;
          p_contact_email?: string;
          p_contact_name?: string;
          p_contact_phone?: string;
          p_ends: string;
          p_grace?: number;
          p_monthly?: number;
          p_notes?: string;
          p_seat_limit: number;
          p_starts: string;
        };
        Returns: undefined;
      };
      platform_copy_setup: { Args: { p_from: string; p_to: string }; Returns: Json };
      platform_enter_company: {
        Args: { p_company: string; p_emergency?: boolean; p_reason?: string };
        Returns: string;
      };
      platform_export_company: { Args: { p_company: string }; Returns: Json };
      platform_factor_remove: { Args: { p_factor: string }; Returns: undefined };
      platform_health: { Args: Record<PropertyKey, never>; Returns: Json };
      platform_invite_cancel: { Args: { p_invite: string }; Returns: undefined };
      platform_invite_manager: {
        Args: { p_company: string; p_days?: number; p_email: string; p_name?: string };
        Returns: string;
      };
      platform_invite_resend: { Args: { p_days?: number; p_invite: string }; Returns: string };
      platform_leave: { Args: Record<PropertyKey, never>; Returns: undefined };
      platform_log_list: {
        Args: { p_limit?: number };
        Returns: {
          action: string;
          actor: Json;
          at: string;
          company: Json;
          company_id: string;
          details: Json;
          id: number;
        }[];
      };
      platform_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      platform_reauth: { Args: { p_password: string }; Returns: Json };
      platform_recovery_generate: { Args: Record<PropertyKey, never>; Returns: string[] };
      platform_retention: { Args: { p_company: string }; Returns: Json };
      platform_security_status: { Args: Record<PropertyKey, never>; Returns: Json };
      platform_set_company: {
        Args: { p_company: string; p_seat_limit: number; p_status: string };
        Returns: undefined;
      };
      platform_set_modules: { Args: { p_company: string; p_modules: Json }; Returns: undefined };
      platform_set_retention: {
        Args: { p_company: string; p_selfie_days: number; p_voice_days: number };
        Returns: undefined;
      };
      platform_setup_close: { Args: { p_company: string }; Returns: undefined };
      platform_setup_open: { Args: { p_company: string }; Returns: string };
      platform_setup_state: { Args: { p_company: string }; Returns: Json };
      platform_support_list: {
        Args: Record<PropertyKey, never>;
        Returns: {
          company: Json;
          company_id: string;
          created_at: string;
          grant_until: string;
          id: string;
          last_from_platform: boolean;
          messages: number;
          status: string;
          subject: string;
          updated_at: string;
        }[];
      };
      platform_support_reply: { Args: { p_body: string; p_request: string }; Returns: undefined };
      platform_support_status: {
        Args: { p_request: string; p_status: string };
        Returns: undefined;
      };
      platform_system_health: { Args: Record<PropertyKey, never>; Returns: Json };
      platform_template_capture: {
        Args: { p_company: string; p_template: string };
        Returns: string;
      };
      platform_template_delete: { Args: { p_id: string }; Returns: undefined };
      platform_template_install: { Args: { p_company: string; p_id: string }; Returns: string };
      platform_template_rename: { Args: { p_id: string; p_name: string }; Returns: undefined };
      point_archive: { Args: { p_id: string }; Returns: undefined };
      point_save: {
        Args: {
          p_id: string;
          p_lat?: number;
          p_lng?: number;
          p_min_staff?: number;
          p_name: Json;
          p_site: string;
        };
        Returns: string;
      };
      precheck_tomorrow: { Args: { p_site: string }; Returns: Json };
      push_claim: {
        Args: { p_limit?: number };
        Returns: {
          data: Json;
          id: number;
          kind: string;
          locale: string;
          subscriptions: Json;
          tag: string;
          urgent: boolean;
          url: string;
          user_id: string;
        }[];
      };
      push_done: {
        Args: { p_failed?: Json; p_gone?: string[]; p_sent: number[] };
        Returns: undefined;
      };
      record_sign_in: { Args: { p_label: string }; Returns: string };
      report_attendance: { Args: { p_from: string; p_site?: string; p_to: string }; Returns: Json };
      report_blockage: { Args: { p_from: string; p_site?: string; p_to: string }; Returns: Json };
      report_compliance: { Args: { p_from: string; p_site?: string; p_to: string }; Returns: Json };
      report_consumption: {
        Args: { p_from: string; p_site?: string; p_to: string };
        Returns: Json;
      };
      report_custom: {
        Args: { p_field: string; p_from: string; p_site?: string; p_to: string };
        Returns: Json;
      };
      report_delays: { Args: { p_from: string; p_site?: string; p_to: string }; Returns: Json };
      report_out_of_range: {
        Args: { p_from: string; p_site?: string; p_to: string };
        Returns: Json;
      };
      report_overrides: { Args: { p_from: string; p_site?: string; p_to: string }; Returns: Json };
      report_roi: { Args: { p_from: string; p_site?: string; p_to: string }; Returns: Json };
      retention_due: {
        Args: { p_limit?: number };
        Returns: {
          bucket: string;
          company_id: string;
          name: string;
        }[];
      };
      retention_mark_purged: { Args: { p_bucket: string; p_names: string[] }; Returns: number };
      return_cancel: { Args: { p_id: string }; Returns: undefined };
      return_confirm: { Args: { p_accept: boolean; p_id: string }; Returns: undefined };
      return_confirm_scan: { Args: { p_token: string }; Returns: Json };
      return_qr: { Args: { p_id: string }; Returns: Json };
      revoke_device: { Args: { p_device: string }; Returns: undefined };
      save_my_profile: {
        Args: {
          p_avatar_path?: string;
          p_full_name: string;
          p_gender?: string;
          p_job_title?: string;
          p_locale: string;
          p_phone?: string;
          p_privacy?: boolean;
        };
        Returns: undefined;
      };
      schedule_archive: { Args: { p_id: string }; Returns: undefined };
      schedule_save: {
        Args: {
          p_assignee?: string;
          p_assignment: string;
          p_calendars?: string[];
          p_id: string;
          p_priority?: string;
          p_role?: string;
          p_rrule: string;
          p_shift?: string;
          p_site: string;
          p_size?: number;
          p_starts_on: string;
          p_template: string;
          p_times: string[];
          p_title?: Json;
        };
        Returns: string;
      };
      schedule_set_paused: {
        Args: { p_id: string; p_paused: boolean; p_until?: string };
        Returns: undefined;
      };
      schedule_week: {
        Args: { p_days?: number; p_from: string; p_site: string };
        Returns: {
          at: string;
          day: string;
          occurrence_at: string;
          schedule_id: string;
          size: number;
          skipped_by: string;
          task_id: string;
          task_status: string;
        }[];
      };
      shortage_update: { Args: { p_request: string; p_status: string }; Returns: undefined };
      site_boundary_points: { Args: { p_site: string }; Returns: Json };
      site_set_boundary: { Args: { p_points: Json; p_site: string }; Returns: undefined };
      staff_request_cancel: { Args: { p_id: string }; Returns: undefined };
      staff_request_create: {
        Args: {
          p_from: string;
          p_from_time?: string;
          p_kind: string;
          p_reason?: string;
          p_swap_with?: string;
          p_to?: string;
          p_to_time?: string;
        };
        Returns: string;
      };
      staff_request_decide: {
        Args: { p_approve: boolean; p_id: string; p_note?: string };
        Returns: undefined;
      };
      staff_request_peer: { Args: { p_accept: boolean; p_id: string }; Returns: undefined };
      support_grant: { Args: { p_hours?: number; p_request: string }; Returns: string };
      support_open: {
        Args: { p_body: string; p_grant_hours?: number; p_subject: string };
        Returns: string;
      };
      support_reply: { Args: { p_body: string; p_request: string }; Returns: undefined };
      support_thread: { Args: { p_request: string }; Returns: Json };
      task_approve: { Args: { p_note?: string; p_task: string }; Returns: string };
      task_cancel: {
        Args: { p_note?: string; p_reason: string; p_task: string };
        Returns: undefined;
      };
      task_check: { Args: { p_task: string }; Returns: string };
      task_clear_flag: { Args: { p_note: string; p_task: string }; Returns: undefined };
      task_comment_add: {
        Args: {
          p_body?: string;
          p_client_id?: string;
          p_delay_reason?: string;
          p_mentions?: string[];
          p_photo_path?: string;
          p_step?: number;
          p_task: string;
        };
        Returns: number;
      };
      task_complete_step: {
        Args: { p_photo?: string; p_position: number; p_task: string; p_values?: Json };
        Returns: Json;
      };
      task_confirm_requirement: {
        Args: { p_photo?: string; p_requirement: string };
        Returns: string;
      };
      task_create: {
        Args: {
          p_assignee?: string;
          p_assignee_role?: string;
          p_due_at: string;
          p_priority?: string;
          p_site: string;
          p_size?: number;
          p_template: string;
          p_title?: Json;
        };
        Returns: string;
      };
      task_override: {
        Args: { p_note?: string; p_reason: string; p_task: string };
        Returns: undefined;
      };
      task_reassign: {
        Args: { p_assignee?: string; p_note?: string; p_role?: string; p_task: string };
        Returns: undefined;
      };
      task_record_permit: {
        Args: { p_ref: string; p_requirement: string; p_valid_until: string };
        Returns: string;
      };
      task_register_photo: {
        Args: {
          p_accuracy?: number;
          p_dhash: string;
          p_id?: string;
          p_lat?: number;
          p_lng?: number;
          p_path: string;
          p_purpose: string;
          p_sha256: string;
          p_step_position?: number;
          p_taken_at: string;
          p_task: string;
        };
        Returns: Json;
      };
      task_reject: {
        Args: { p_note?: string; p_reason: string; p_step: number; p_task: string };
        Returns: undefined;
      };
      task_start: { Args: { p_task: string }; Returns: undefined };
      task_submit: { Args: { p_final_photo?: string; p_task: string }; Returns: undefined };
      task_swap_asset: { Args: { p_asset: string; p_requirement: string }; Returns: string };
      team_add_member: {
        Args: { p_role: string; p_site: string; p_user: string };
        Returns: string;
      };
      team_member_actions: { Args: { p_membership: string }; Returns: Json };
      team_reactivate: { Args: { p_membership: string }; Returns: undefined };
      team_remove: { Args: { p_membership: string; p_reason?: string }; Returns: undefined };
      team_set_role: { Args: { p_membership: string; p_role: string }; Returns: undefined };
      team_suspend: { Args: { p_membership: string; p_reason?: string }; Returns: undefined };
      team_transfer_ownership: {
        Args: { p_membership: string; p_my_role?: string };
        Returns: undefined;
      };
      touch_device: { Args: Record<PropertyKey, never>; Returns: undefined };
      tpl_create: { Args: { p_department?: string; p_name: Json }; Returns: string };
      tpl_new_draft: { Args: { p_template: string }; Returns: string };
      tpl_publish: { Args: { p_note?: Json; p_version: string }; Returns: undefined };
      tpl_save_draft: {
        Args: {
          p_name: Json;
          p_requirements: Json;
          p_settings: Json;
          p_steps: Json;
          p_version: string;
        };
        Returns: undefined;
      };
      user_id_for_email: { Args: { p_email: string }; Returns: string };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
