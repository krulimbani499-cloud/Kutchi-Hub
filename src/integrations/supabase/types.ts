export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ad_slots: {
        Row: {
          created_at: string
          description: string | null
          display_order: number
          id: string
          is_active: boolean
          max_active: number
          name: string
          price_monthly: number
          price_yearly: number
          slot_key: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          max_active?: number
          name: string
          price_monthly?: number
          price_yearly?: number
          slot_key: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          max_active?: number
          name?: string
          price_monthly?: number
          price_yearly?: number
          slot_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          actor_id: string | null
          created_at: string
          details: Json
          event_type: string
          id: string
          target_user_id: string | null
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          details?: Json
          event_type: string
          id?: string
          target_user_id?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          details?: Json
          event_type?: string
          id?: string
          target_user_id?: string | null
        }
        Relationships: []
      }
      banner_ads: {
        Row: {
          active: boolean
          business_id: string | null
          category_id: string | null
          city: string
          created_at: string
          cta_label: string | null
          cta_url: string | null
          end_at: string | null
          id: string
          image_url: string
          mobile_image_url: string | null
          owner_id: string | null
          placement: string
          priority: number
          show_all_cities: boolean
          start_at: string
          subtitle: string | null
          title: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          business_id?: string | null
          category_id?: string | null
          city: string
          created_at?: string
          cta_label?: string | null
          cta_url?: string | null
          end_at?: string | null
          id?: string
          image_url: string
          mobile_image_url?: string | null
          owner_id?: string | null
          placement?: string
          priority?: number
          show_all_cities?: boolean
          start_at?: string
          subtitle?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          business_id?: string | null
          category_id?: string | null
          city?: string
          created_at?: string
          cta_label?: string | null
          cta_url?: string | null
          end_at?: string | null
          id?: string
          image_url?: string
          mobile_image_url?: string | null
          owner_id?: string | null
          placement?: string
          priority?: number
          show_all_cities?: boolean
          start_at?: string
          subtitle?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "banner_ads_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "banner_ads_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      business_claims: {
        Row: {
          business_id: string
          created_at: string
          id: string
          message: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          message?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          message?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_claims_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_enquiries: {
        Row: {
          business_id: string
          city: string | null
          created_at: string
          email: string | null
          id: string
          message: string | null
          name: string
          phone: string
          service_needed: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          business_id: string
          city?: string | null
          created_at?: string
          email?: string | null
          id?: string
          message?: string | null
          name: string
          phone: string
          service_needed?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          business_id?: string
          city?: string | null
          created_at?: string
          email?: string | null
          id?: string
          message?: string | null
          name?: string
          phone?: string
          service_needed?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "business_enquiries_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_events: {
        Row: {
          business_id: string
          created_at: string
          event_type: string
          id: string
          ip_hash: string | null
          referrer: string | null
          user_id: string | null
        }
        Insert: {
          business_id: string
          created_at?: string
          event_type: string
          id?: string
          ip_hash?: string | null
          referrer?: string | null
          user_id?: string | null
        }
        Update: {
          business_id?: string
          created_at?: string
          event_type?: string
          id?: string
          ip_hash?: string | null
          referrer?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "business_events_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_favorites: {
        Row: {
          business_id: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_favorites_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_photos: {
        Row: {
          business_id: string
          caption: string | null
          created_at: string
          display_order: number
          id: string
          url: string
        }
        Insert: {
          business_id: string
          caption?: string | null
          created_at?: string
          display_order?: number
          id?: string
          url: string
        }
        Update: {
          business_id?: string
          caption?: string | null
          created_at?: string
          display_order?: number
          id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_photos_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_products: {
        Row: {
          active: boolean
          business_id: string
          category: string | null
          created_at: string
          description: string | null
          discount_price: number | null
          display_order: number
          id: string
          image_urls: string[]
          in_stock: boolean
          link_url: string | null
          name: string
          price: number | null
          stock: number | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          business_id: string
          category?: string | null
          created_at?: string
          description?: string | null
          discount_price?: number | null
          display_order?: number
          id?: string
          image_urls?: string[]
          in_stock?: boolean
          link_url?: string | null
          name: string
          price?: number | null
          stock?: number | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          business_id?: string
          category?: string | null
          created_at?: string
          description?: string | null
          discount_price?: number | null
          display_order?: number
          id?: string
          image_urls?: string[]
          in_stock?: boolean
          link_url?: string | null
          name?: string
          price?: number | null
          stock?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_products_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_reviews: {
        Row: {
          business_id: string
          created_at: string
          helpful_count: number
          id: string
          owner_reply: string | null
          owner_reply_at: string | null
          rating: number
          review: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          helpful_count?: number
          id?: string
          owner_reply?: string | null
          owner_reply_at?: string | null
          rating: number
          review?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          helpful_count?: number
          id?: string
          owner_reply?: string | null
          owner_reply_at?: string | null
          rating?: number
          review?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_reviews_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_services: {
        Row: {
          active: boolean
          business_id: string
          created_at: string
          description: string | null
          display_order: number
          id: string
          image_url: string | null
          name: string
          price: number | null
          price_unit: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          business_id: string
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          name: string
          price?: number | null
          price_unit?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          business_id?: string
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          name?: string
          price?: number | null
          price_unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_services_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      business_subscriptions: {
        Row: {
          amount_paid: number | null
          billing_cycle: string
          business_id: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          notes: string | null
          payment_ref: string | null
          plan_id: string
          started_at: string
          status: string
          updated_at: string
        }
        Insert: {
          amount_paid?: number | null
          billing_cycle?: string
          business_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          notes?: string | null
          payment_ref?: string | null
          plan_id: string
          started_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount_paid?: number | null
          billing_cycle?: string
          business_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          notes?: string | null
          payment_ref?: string | null
          plan_id?: string
          started_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_subscriptions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      businesses: {
        Row: {
          address: string | null
          area: string | null
          app_discount_label: string | null
          app_discount_percent: number | null
          app_discount_valid_until: string | null
          catalog_link: string | null
          catalog_name: string | null
          catalog_url: string | null
          category_id: string | null
          contact_name: string | null
          quick_lead: boolean
          city: string | null
          created_at: string
          current_plan_id: string | null
          description: string | null
          email: string | null
          facebook_url: string | null
          featured_image: string | null
          google_maps_url: string | null
          hours: Json | null
          id: string
          instagram_url: string | null
          lead_source: string | null
          latitude: number | null
          longitude: number | null
          name: string
          owner_id: string | null
          phone: string | null
          phone_secondary: string | null
          pincode: string | null
          plan_featured: boolean
          plan_tier_order: number
          plan_top_ranking: boolean
          show_products: boolean
          show_services: boolean
          slug: string
          state: string | null
          status: string
          updated_at: string
          verified: boolean
          website: string | null
          youtube_url: string | null
        }
        Insert: {
          address?: string | null
          area?: string | null
          app_discount_label?: string | null
          app_discount_percent?: number | null
          app_discount_valid_until?: string | null
          catalog_link?: string | null
          catalog_name?: string | null
          catalog_url?: string | null
          category_id?: string | null
          contact_name?: string | null
          quick_lead?: boolean
          city?: string | null
          created_at?: string
          current_plan_id?: string | null
          description?: string | null
          email?: string | null
          facebook_url?: string | null
          featured_image?: string | null
          google_maps_url?: string | null
          hours?: Json | null
          id?: string
          instagram_url?: string | null
          lead_source?: string | null
          latitude?: number | null
          longitude?: number | null
          name: string
          owner_id?: string | null
          phone?: string | null
          phone_secondary?: string | null
          pincode?: string | null
          plan_featured?: boolean
          plan_tier_order?: number
          plan_top_ranking?: boolean
          show_products?: boolean
          show_services?: boolean
          slug: string
          state?: string | null
          status?: string
          updated_at?: string
          verified?: boolean
          website?: string | null
          youtube_url?: string | null
        }
        Update: {
          address?: string | null
          area?: string | null
          app_discount_label?: string | null
          app_discount_percent?: number | null
          app_discount_valid_until?: string | null
          catalog_link?: string | null
          catalog_name?: string | null
          catalog_url?: string | null
          category_id?: string | null
          contact_name?: string | null
          quick_lead?: boolean
          city?: string | null
          created_at?: string
          current_plan_id?: string | null
          description?: string | null
          email?: string | null
          facebook_url?: string | null
          featured_image?: string | null
          google_maps_url?: string | null
          hours?: Json | null
          id?: string
          instagram_url?: string | null
          lead_source?: string | null
          latitude?: number | null
          longitude?: number | null
          name?: string
          owner_id?: string | null
          phone?: string | null
          phone_secondary?: string | null
          pincode?: string | null
          plan_featured?: boolean
          plan_tier_order?: number
          plan_top_ranking?: boolean
          show_products?: boolean
          show_services?: boolean
          slug?: string
          state?: string | null
          status?: string
          updated_at?: string
          verified?: boolean
          website?: string | null
          youtube_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "businesses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "businesses_current_plan_id_fkey"
            columns: ["current_plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          color: string | null
          created_at: string
          // who added the category (null for the original ones); needs supabase/pending/category-creator
          created_by: string | null
          display_order: number
          icon: string | null
          icon_url: string | null
          id: string
          name: string
          parent_id: string | null
          popular_featured: boolean
          popular_image_url: string | null
          slug: string
          updated_at: string
        }
        Insert: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          display_order?: number
          icon?: string | null
          icon_url?: string | null
          id?: string
          name: string
          parent_id?: string | null
          popular_featured?: boolean
          popular_image_url?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          display_order?: number
          icon?: string | null
          icon_url?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          popular_featured?: boolean
          popular_image_url?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_claims: {
        Row: {
          business_id: string
          claimed_at: string
          code: string
          discount_percent: number | null
          id: string
          user_id: string | null
        }
        Insert: {
          business_id: string
          claimed_at?: string
          code: string
          discount_percent?: number | null
          id?: string
          user_id?: string | null
        }
        Update: {
          business_id?: string
          claimed_at?: string
          code?: string
          discount_percent?: number | null
          id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "discount_claims_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          category: string | null
          city: string | null
          contact: string | null
          created_at: string
          created_by: string | null
          description: string | null
          end_at: string | null
          id: string
          image_url: string | null
          link_url: string | null
          location: string | null
          published: boolean
          start_at: string
          title: string
          updated_at: string
        }
        Insert: {
          category?: string | null
          city?: string | null
          contact?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_at?: string | null
          id?: string
          image_url?: string | null
          link_url?: string | null
          location?: string | null
          published?: boolean
          start_at: string
          title: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          city?: string | null
          contact?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_at?: string | null
          id?: string
          image_url?: string | null
          link_url?: string | null
          location?: string | null
          published?: boolean
          start_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          link_url: string | null
          read: boolean
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          link_url?: string | null
          read?: boolean
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          link_url?: string | null
          read?: boolean
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      plans: {
        Row: {
          analytics_access: boolean
          banner_ad_slots: number
          color: string | null
          created_at: string
          description: string | null
          featured_listing: boolean
          features: Json
          icon: string | null
          id: string
          is_active: boolean
          is_popular: boolean
          max_events: number | null
          max_photos: number | null
          max_products: number | null
          max_services: number | null
          name: string
          price_monthly: number
          price_yearly: number
          priority_support: boolean
          slug: string
          tier_order: number
          top_ranking: boolean
          unlimited_leads: boolean
          updated_at: string
          verified_badge: boolean
        }
        Insert: {
          analytics_access?: boolean
          banner_ad_slots?: number
          color?: string | null
          created_at?: string
          description?: string | null
          featured_listing?: boolean
          features?: Json
          icon?: string | null
          id?: string
          is_active?: boolean
          is_popular?: boolean
          max_events?: number | null
          max_photos?: number | null
          max_products?: number | null
          max_services?: number | null
          name: string
          price_monthly?: number
          price_yearly?: number
          priority_support?: boolean
          slug: string
          tier_order?: number
          top_ranking?: boolean
          unlimited_leads?: boolean
          updated_at?: string
          verified_badge?: boolean
        }
        Update: {
          analytics_access?: boolean
          banner_ad_slots?: number
          color?: string | null
          created_at?: string
          description?: string | null
          featured_listing?: boolean
          features?: Json
          icon?: string | null
          id?: string
          is_active?: boolean
          is_popular?: boolean
          max_events?: number | null
          max_photos?: number | null
          max_products?: number | null
          max_services?: number | null
          name?: string
          price_monthly?: number
          price_yearly?: number
          priority_support?: boolean
          slug?: string
          tier_order?: number
          top_ranking?: boolean
          unlimited_leads?: boolean
          updated_at?: string
          verified_badge?: boolean
        }
        Relationships: []
      }
      point_events: {
        Row: {
          action: string
          created_at: string
          id: string
          points: number
          ref_id: string | null
          user_id: string
        }
        Insert: {
          action: string
          created_at?: string
          id?: string
          points: number
          ref_id?: string | null
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          points?: number
          ref_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          id: string
          phone: string | null
          referral_code: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          phone?: string | null
          referral_code?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          phone?: string | null
          referral_code?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      referrals: {
        Row: {
          code_used: string
          created_at: string
          id: string
          referred_id: string
          referrer_id: string
          status: string
        }
        Insert: {
          code_used: string
          created_at?: string
          id?: string
          referred_id: string
          referrer_id: string
          status?: string
        }
        Update: {
          code_used?: string
          created_at?: string
          id?: string
          referred_id?: string
          referrer_id?: string
          status?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          admin_notes: string | null
          created_at: string
          details: string | null
          entity_id: string
          entity_type: string
          id: string
          reason: string
          reporter_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          admin_notes?: string | null
          created_at?: string
          details?: string | null
          entity_id: string
          entity_type: string
          id?: string
          reason: string
          reporter_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          admin_notes?: string | null
          created_at?: string
          details?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          reason?: string
          reporter_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      leaderboard_v: {
        Row: {
          avatar_url: string | null
          display_name: string | null
          events_count: number | null
          total_points: number | null
          user_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      apply_referral_code: { Args: { _code: string }; Returns: Json }
      award_points: {
        Args: {
          _action: string
          _points: number
          _ref_id: string
          _user_id: string
        }
        Returns: undefined
      }
      business_can_use_catalog: {
        Args: { _business_id: string }
        Returns: boolean
      }
      business_owner_can_edit: {
        Args: { _business_id: string }
        Returns: boolean
      }
      business_visible_to_caller: {
        Args: { _business_id: string }
        Returns: boolean
      }
      generate_referral_code: { Args: never; Returns: string }
      get_business_plan: {
        Args: { _business_id: string }
        Returns: {
          analytics_access: boolean
          banner_ad_slots: number
          featured_listing: boolean
          max_events: number
          max_photos: number
          max_products: number
          max_services: number
          plan_id: string
          plan_slug: string
          priority_support: boolean
          tier_order: number
          top_ranking: boolean
          unlimited_leads: boolean
          verified_badge: boolean
        }[]
      }
      get_leaderboard: {
        Args: { _limit?: number }
        Returns: {
          avatar_url: string
          display_name: string
          events_count: number
          total_points: number
          user_id: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "user" | "business_owner" | "admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["user", "business_owner", "admin"],
    },
  },
} as const
