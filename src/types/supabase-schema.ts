
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "invoice_lines": {
                  Row: {
                    "amount": number,"billing_rate": number,"developer_name": string,"hours": number,"id": string,"invoice_id": string,"minutes": number,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"billing_rate": number,"developer_name": string,"hours": number,"id"?: string,"invoice_id": string,"minutes": number,"user_id"?: string | null
                  }
                  Update: {
                    "amount"?: number,"billing_rate"?: number,"developer_name"?: string,"hours"?: number,"id"?: string,"invoice_id"?: string,"minutes"?: number,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_lines_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_lines_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "client_name": string,"created_at": string,"currency": string,"id": string,"issue_date": string,"issuer_email": string,"issuer_id": string | null,"issuer_name": string,"number": string,"period_end": string,"period_start": string,"project_id": string,"project_name": string,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "client_name": string,"created_at"?: string,"currency"?: string,"id"?: string,"issue_date": string,"issuer_email": string,"issuer_id"?: string | null,"issuer_name": string,"number": string,"period_end": string,"period_start": string,"project_id": string,"project_name": string,"total": number
                  }
                  Update: {
                    "client_name"?: string,"created_at"?: string,"currency"?: string,"id"?: string,"issue_date"?: string,"issuer_email"?: string,"issuer_id"?: string | null,"issuer_name"?: string,"number"?: string,"period_end"?: string,"period_start"?: string,"project_id"?: string,"project_name"?: string,"total"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_issuer_id_fkey"
      columns: ["issuer_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"leave_allowances": {
                  Row: {
                    "created_at": string,"days": number,"id": string,"leave_type": Database["public"]['Enums']["leave_type"],"updated_at": string,"user_id": string,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"days": number,"id"?: string,"leave_type": Database["public"]['Enums']["leave_type"],"updated_at"?: string,"user_id": string,"year": number
                  }
                  Update: {
                    "created_at"?: string,"days"?: number,"id"?: string,"leave_type"?: Database["public"]['Enums']["leave_type"],"updated_at"?: string,"user_id"?: string,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "leave_allowances_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"leave_requests": {
                  Row: {
                    "created_at": string,"decided_at": string | null,"decided_by": string | null,"end_date": string,"id": string,"leave_type": Database["public"]['Enums']["leave_type"],"note": string | null,"start_date": string,"status": Database["public"]['Enums']["leave_status"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"end_date": string,"id"?: string,"leave_type": Database["public"]['Enums']["leave_type"],"note"?: string | null,"start_date": string,"status"?: Database["public"]['Enums']["leave_status"],"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"end_date"?: string,"id"?: string,"leave_type"?: Database["public"]['Enums']["leave_type"],"note"?: string | null,"start_date"?: string,"status"?: Database["public"]['Enums']["leave_status"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "leave_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leave_requests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"project_members": {
                  Row: {
                    "created_at": string,"project_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"project_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"project_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_members_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"project_rates": {
                  Row: {
                    "created_at": string,"project_id": string,"rate": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"project_id": string,"rate"?: number | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"project_id"?: string,"rate"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_rates_member_fkey"
      columns: ["project_id","user_id"]
isOneToOne: true
      referencedRelation: "project_members"
      referencedColumns: ["project_id","user_id"]
    }
                  ]
                },"projects": {
                  Row: {
                    "client": string,"created_at": string,"end_date": string | null,"id": string,"links": NonNullable<Json>,"manager_id": string | null,"name": string,"note": string | null,"picture_url": string | null,"start_date": string | null,"status": Database["public"]['Enums']["project_status"],"type": Database["public"]['Enums']["project_type"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client"?: string,"created_at"?: string,"end_date"?: string | null,"id"?: string,"links"?: NonNullable<Json>,"manager_id"?: string | null,"name": string,"note"?: string | null,"picture_url"?: string | null,"start_date"?: string | null,"status"?: Database["public"]['Enums']["project_status"],"type"?: Database["public"]['Enums']["project_type"],"updated_at"?: string
                  }
                  Update: {
                    "client"?: string,"created_at"?: string,"end_date"?: string | null,"id"?: string,"links"?: NonNullable<Json>,"manager_id"?: string | null,"name"?: string,"note"?: string | null,"picture_url"?: string | null,"start_date"?: string | null,"status"?: Database["public"]['Enums']["project_status"],"type"?: Database["public"]['Enums']["project_type"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "projects_manager_id_fkey"
      columns: ["manager_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"tracker_reviews": {
                  Row: {
                    "action": Database["public"]['Enums']["tracker_review_action"],"actor_id": string | null,"created_at": string,"id": string,"note": string | null,"previous_status": Database["public"]['Enums']["tracker_status"],"tracker_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": Database["public"]['Enums']["tracker_review_action"],"actor_id"?: string | null,"created_at"?: string,"id"?: string,"note"?: string | null,"previous_status": Database["public"]['Enums']["tracker_status"],"tracker_id"?: string | null
                  }
                  Update: {
                    "action"?: Database["public"]['Enums']["tracker_review_action"],"actor_id"?: string | null,"created_at"?: string,"id"?: string,"note"?: string | null,"previous_status"?: Database["public"]['Enums']["tracker_status"],"tracker_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tracker_reviews_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tracker_reviews_tracker_id_fkey"
      columns: ["tracker_id"]
isOneToOne: false
      referencedRelation: "trackers"
      referencedColumns: ["id"]
    }
                  ]
                },"trackers": {
                  Row: {
                    "created_at": string,"date": string,"description": string | null,"duration_minutes": number,"id": string,"invoice_id": string | null,"is_live": boolean,"live_duration_minutes": number,"live_status": Database["public"]['Enums']["tracker_live_status"] | null,"project_id": string,"review_note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"start_live_date": string | null,"status": Database["public"]['Enums']["tracker_status"],"transaction_id": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"date": string,"description"?: string | null,"duration_minutes"?: number,"id"?: string,"invoice_id"?: string | null,"is_live"?: boolean,"live_duration_minutes"?: number,"live_status"?: Database["public"]['Enums']["tracker_live_status"] | null,"project_id": string,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"start_live_date"?: string | null,"status"?: Database["public"]['Enums']["tracker_status"],"transaction_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"date"?: string,"description"?: string | null,"duration_minutes"?: number,"id"?: string,"invoice_id"?: string | null,"is_live"?: boolean,"live_duration_minutes"?: number,"live_status"?: Database["public"]['Enums']["tracker_live_status"] | null,"project_id"?: string,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"start_live_date"?: string | null,"status"?: Database["public"]['Enums']["tracker_status"],"transaction_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trackers_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trackers_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trackers_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trackers_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"user_access": {
                  Row: {
                    "created_at": string,"is_blocked": boolean,"is_confirmed": boolean,"role": Database["public"]['Enums']["user_role"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"is_blocked"?: boolean,"is_confirmed"?: boolean,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"is_blocked"?: boolean,"is_confirmed"?: boolean,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_access_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"users": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"date_employment": string | null,"email": string,"first_name": string,"id": string,"last_name": string,"linkedin": string | null,"phone": string | null,"positions": Json | null,"time_zone": string | null,"updated_at": string,"upwork": string | null,"username": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"date_employment"?: string | null,"email": string,"first_name": string,"id": string,"last_name": string,"linkedin"?: string | null,"phone"?: string | null,"positions"?: Json | null,"time_zone"?: string | null,"updated_at"?: string,"upwork"?: string | null,"username": string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"date_employment"?: string | null,"email"?: string,"first_name"?: string,"id"?: string,"last_name"?: string,"linkedin"?: string | null,"phone"?: string | null,"positions"?: Json | null,"time_zone"?: string | null,"updated_at"?: string,"upwork"?: string | null,"username"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "create_invoice":
{ Args: { "period_end": string,"period_start": string,"target_project_id": string }; Returns: string
                           },
"create_project":
{ Args: { "manager_ids"?: (string)[],"project_client"?: string,"project_name": string,"project_note"?: string,"responsible_id": string }; Returns: string
                           },
"discard_live_tracker":
{ Args: { "target_tracker_id": string }; Returns: {
              "created_at": string,
"date": string,
"description": string | null,
"duration_minutes": number,
"id": string,
"invoice_id": string | null,
"is_live": boolean,
"live_duration_minutes": number,
"live_status": Database["public"]['Enums']["tracker_live_status"] | null,
"project_id": string,
"review_note": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"start_live_date": string | null,
"status": Database["public"]['Enums']["tracker_status"],
"transaction_id": string | null,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "trackers"
        isOneToOne: true
        isSetofReturn: false
      } },
"finish_live_tracker":
{ Args: { "target_date": string,"target_description": string,"target_duration_minutes": number,"target_project_id": string,"target_tracker_id": string }; Returns: {
              "created_at": string,
"date": string,
"description": string | null,
"duration_minutes": number,
"id": string,
"invoice_id": string | null,
"is_live": boolean,
"live_duration_minutes": number,
"live_status": Database["public"]['Enums']["tracker_live_status"] | null,
"project_id": string,
"review_note": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"start_live_date": string | null,
"status": Database["public"]['Enums']["tracker_status"],
"transaction_id": string | null,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "trackers"
        isOneToOne: true
        isSetofReturn: false
      } },
"get_project_people":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"first_name": string,"id": string,"is_blocked": boolean,"is_confirmed": boolean,"last_name": string,"positions": Json,"role": Database["public"]['Enums']["user_role"]
            }[]
                           },
"get_report_time":
{ Args: { "from_date": string,"to_date": string }; Returns: {
              "minutes": number,"project_id": string,"user_id": string
            }[]
                           },
"pause_live_tracker":
{ Args: { "target_tracker_id": string }; Returns: {
              "created_at": string,
"date": string,
"description": string | null,
"duration_minutes": number,
"id": string,
"invoice_id": string | null,
"is_live": boolean,
"live_duration_minutes": number,
"live_status": Database["public"]['Enums']["tracker_live_status"] | null,
"project_id": string,
"review_note": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"start_live_date": string | null,
"status": Database["public"]['Enums']["tracker_status"],
"transaction_id": string | null,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "trackers"
        isOneToOne: true
        isSetofReturn: false
      } },
"restart_live_tracker":
{ Args: { "target_tracker_id": string }; Returns: {
              "created_at": string,
"date": string,
"description": string | null,
"duration_minutes": number,
"id": string,
"invoice_id": string | null,
"is_live": boolean,
"live_duration_minutes": number,
"live_status": Database["public"]['Enums']["tracker_live_status"] | null,
"project_id": string,
"review_note": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"start_live_date": string | null,
"status": Database["public"]['Enums']["tracker_status"],
"transaction_id": string | null,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "trackers"
        isOneToOne: true
        isSetofReturn: false
      } },
"resume_live_tracker":
{ Args: { "target_tracker_id": string }; Returns: {
              "created_at": string,
"date": string,
"description": string | null,
"duration_minutes": number,
"id": string,
"invoice_id": string | null,
"is_live": boolean,
"live_duration_minutes": number,
"live_status": Database["public"]['Enums']["tracker_live_status"] | null,
"project_id": string,
"review_note": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"start_live_date": string | null,
"status": Database["public"]['Enums']["tracker_status"],
"transaction_id": string | null,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "trackers"
        isOneToOne: true
        isSetofReturn: false
      } },
"start_live_tracker":
{ Args: { "target_description"?: string,"target_project_id": string }; Returns: {
              "created_at": string,
"date": string,
"description": string | null,
"duration_minutes": number,
"id": string,
"invoice_id": string | null,
"is_live": boolean,
"live_duration_minutes": number,
"live_status": Database["public"]['Enums']["tracker_live_status"] | null,
"project_id": string,
"review_note": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"start_live_date": string | null,
"status": Database["public"]['Enums']["tracker_status"],
"transaction_id": string | null,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "trackers"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "leave_status": "pending"|"approved"|"rejected"|"cancelled","leave_type": "vacation"|"sick_leave","project_status": "active"|"archived","project_type": "fixed_price"|"non_profit"|"time_material","tracker_live_status": "finish"|"pause"|"start","tracker_review_action": "approved"|"rejected"|"undone","tracker_status": "approved"|"new"|"rejected","user_role": "worker"|"manager"|"admin"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "leave_status": ["pending", "approved", "rejected", "cancelled"],"leave_type": ["vacation", "sick_leave"],"project_status": ["active", "archived"],"project_type": ["fixed_price", "non_profit", "time_material"],"tracker_live_status": ["finish", "pause", "start"],"tracker_review_action": ["approved", "rejected", "undone"],"tracker_status": ["approved", "new", "rejected"],"user_role": ["worker", "manager", "admin"]
          }
        }
} as const
