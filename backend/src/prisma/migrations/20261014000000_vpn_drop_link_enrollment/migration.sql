-- Pro (ee/vpn): the link-based enrollment (design A, /api/vpn/enroll) is removed — enrollment
-- goes through the throwaway identity (vpn_pending_enrollments). Its sessions table goes too.

-- DropForeignKey
ALTER TABLE "vpn_enrollment_sessions" DROP CONSTRAINT "vpn_enrollment_sessions_meshNodeId_fkey";

-- DropTable
DROP TABLE "vpn_enrollment_sessions";

-- DropEnum
DROP TYPE "VpnEnrollmentStatus";
