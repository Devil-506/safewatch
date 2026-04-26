import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Users, Shield, Crown, Loader2, Search, UserCheck } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";

interface TeamMember {
  id: string;
  name: string;
  email: string | null;
  role: string;
  created_at: string;
  patient_count?: number;
}

const TeamManagement = () => {
  const { user } = useAuth();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!user) return;

    const fetchTeam = async () => {
      try {
        setLoading(true);

        // ✅ FIX: Only ONE session declaration
        const { data: { session } } = await supabase.auth.getSession();

        if (!session) {
          setLoading(false);
          return;
        }

        const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";

        const res = await fetch(`${API_URL}/api/admin/users`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });

        if (!res.ok) {
          toast.error("Failed to load team");
          return;
        }

        const resData = await res.json();
        setMembers(resData.users || []);

      } catch (error) {
        console.error("Fetch error:", error);
        toast.error("Something went wrong");
      } finally {
        setLoading(false); // ✅ always stops loading
      }
    };

    fetchTeam();
  }, [user]);

  const updateRole = async (memberId: string, newRole: string) => {
    try {
      const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
      const { data: { session } } = await supabase.auth.getSession();

      const res = await fetch(`${API_URL}/api/admin/users/${memberId}/role`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({ role: newRole }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || "Failed to update role");
        return;
      }

      // ✅ instant UI update
      setMembers((prev) =>
        prev.map((m) =>
          m.id === memberId ? { ...m, role: newRole } : m
        )
      );

      toast.success("Role updated");

    } catch (err) {
      console.error(err);
      toast.error("Network error");
    }
  };

  // ✅ safer filter
  const filtered = members.filter(
    (m) =>
      (m.name || "").toLowerCase().includes(search.toLowerCase()) ||
      (m.email || "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex items-center gap-2 mb-1">
          <Users className="h-5 w-5 text-primary" />
          <h1 className="text-lg md:text-2xl font-bold">Team Management</h1>
          <Badge variant="outline" className="text-[8px] rounded-full border-primary/30 text-primary">
            Server-secured
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          All actions are verified server-side. Role changes go through the backend API.
        </p>
      </motion.div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search team members..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-10 rounded-xl h-9 text-xs"
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <Card className="glass rounded-2xl">
          <CardContent className="p-3 flex items-center gap-3">
            <Users className="h-4 w-4 text-primary" />
            <div>
              <p className="text-lg font-bold">{members.length}</p>
              <p className="text-[10px] text-muted-foreground">Total Members</p>
            </div>
          </CardContent>
        </Card>

        <Card className="glass rounded-2xl">
          <CardContent className="p-3 flex items-center gap-3">
            <Crown className="h-4 w-4 text-warning" />
            <div>
              <p className="text-lg font-bold">
                {members.filter((m) => m.role === "admin").length}
              </p>
              <p className="text-[10px] text-muted-foreground">Admins</p>
            </div>
          </CardContent>
        </Card>

        <Card className="glass rounded-2xl">
          <CardContent className="p-3 flex items-center gap-3">
            <UserCheck className="h-4 w-4 text-accent" />
            <div>
              <p className="text-lg font-bold">
                {members.filter((m) => m.role === "caregiver").length}
              </p>
              <p className="text-[10px] text-muted-foreground">Caregivers</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((member, i) => (
            <motion.div
              key={member.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
            >
              <Card className="glass rounded-2xl">
                <CardContent className="p-3 flex items-center gap-3">

                  <Avatar className="h-10 w-10">
                    <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                      {member.name
                        ? member.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)
                        : "??"}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {member.name || "Unnamed"}
                    </p>

                    <p className="text-[10px] text-muted-foreground truncate">
                      {member.email || "No email"} · {member.patient_count ?? 0} patient{member.patient_count !== 1 ? "s" : ""}
                    </p>
                  </div>

                  {member.id !== user?.id ? (
                    <Select
                      value={member.role}
                      onValueChange={(val) => updateRole(member.id, val)}
                    >
                      <SelectTrigger className="w-[110px] h-8 text-[10px] rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="caregiver">Caregiver</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge variant="outline" className="text-[9px] rounded-full">
                      You
                    </Badge>
                  )}

                </CardContent>
              </Card>
            </motion.div>
          ))}

          {filtered.length === 0 && (
            <div className="text-center py-12">
              <Users className="h-10 w-10 mx-auto text-muted-foreground/20 mb-2" />
              <p className="text-xs text-muted-foreground">No team members found</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TeamManagement;
