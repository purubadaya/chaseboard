import "next-auth";
declare module "next-auth" {
  interface Session {
    firmId?: string;
    userId?: string;
  }
  interface User {
    firmId?: string;
  }
}
