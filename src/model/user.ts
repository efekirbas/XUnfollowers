export interface UserNode {
  readonly id: string;
  readonly username: string;
  readonly full_name: string;
  readonly profile_pic_url: string;
  readonly bio?: string;
  readonly is_private: boolean;
  readonly is_verified: boolean;
  readonly is_default_avatar?: boolean;
  readonly followed_by_viewer: boolean;
  readonly follows_viewer: boolean;
  readonly scan_index?: number;
  readonly scroll_y?: number;
}
