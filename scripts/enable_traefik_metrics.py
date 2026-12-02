#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""
enable_traefik_metrics.py — active les métriques Prometheus de Traefik (data plane)
sur les instances gérées par CentralDispatch, instance par instance.

À exécuter SUR L'HÔTE PROD (là où tournent les conteneurs Traefik + la DB).
N'utilise ni l'API HTTP (pas d'auth requise) ni le runtime de l'app.

Ce qu'il fait, par instance :
  1. assigne un metricsPort unique (en DB)
  2. injecte le bloc `metrics` + l'entrypoint `metrics` (:8082) dans traefik.yml
  3. recrée le conteneur en ÉPINGLANT l'image courante (pas d'upgrade surprise)
     et en publiant metricsPort:8082

Sécurité : metrics reste sur le port hôte (LAN), pas exposé publiquement.

Dépendances : python3, docker CLI, pyyaml.  (pip install pyyaml)

Exemples :
  # Lister l'état actuel
  python3 enable_traefik_metrics.py list

  # Simuler (aucune modif)
  python3 enable_traefik_metrics.py apply --base 28082 --dry-run

  # Activer sur toutes les instances sans metricsPort, à partir de 28082
  python3 enable_traefik_metrics.py apply --base 28082

  # Cibler certaines instances
  python3 enable_traefik_metrics.py apply --base 28082 --only traefik-main,traefik-example-com
"""
import argparse
import json
import subprocess
import sys

try:
    import yaml
except ImportError:
    sys.exit("pyyaml manquant — installe-le : pip install pyyaml")

# --- Réglages par défaut (adapter si besoin) -------------------------------
DB_CONTAINER = "traefik-manager-db"
DB_USER = "traefik_manager"
DB_NAME = "traefik_manager"
METRICS_INTERNAL_PORT = 8082  # port interne fixe de l'entrypoint Traefik metrics
# ---------------------------------------------------------------------------


def run(cmd, check=True, capture=True):
    """Exécute une commande shell et renvoie stdout (str)."""
    res = subprocess.run(cmd, capture_output=capture, text=True)
    if check and res.returncode != 0:
        sys.exit(f"Échec: {' '.join(cmd)}\n{res.stderr.strip()}")
    return res.stdout.strip() if capture else ""


def psql(query):
    """Lance une requête SQL via le conteneur Postgres, renvoie les lignes (TSV)."""
    out = run([
        "docker", "exec", DB_CONTAINER,
        "psql", "-U", DB_USER, "-d", DB_NAME, "-tAF", "\t", "-c", query,
    ])
    # psql drops a trailing empty field (e.g. NULL metricsPort), so a row may
    # come back with fewer columns than selected — callers must tolerate it.
    return [line.split("\t") for line in out.splitlines() if line]


def list_instances():
    """Renvoie [{id, name, containerName, metricsPort|None}] depuis la DB."""
    rows = psql(
        'SELECT id, name, "containerName", COALESCE("metricsPort"::text, \'\') '
        'FROM "TraefikInstance" ORDER BY role, name;'
    )
    out = []
    for r in rows:
        r = (r + ["", "", "", ""])[:4]  # pad short rows (NULL metricsPort)
        out.append({
            "id": r[0], "name": r[1], "containerName": r[2],
            "metricsPort": int(r[3]) if r[3] else None,
        })
    return out


def used_ports():
    """Ports metrics déjà attribués (pour éviter les collisions)."""
    return {i["metricsPort"] for i in list_instances() if i["metricsPort"]}


def container_exists(name):
    out = run(["docker", "ps", "-a", "--filter", f"name=^{name}$", "--format", "{{.Names}}"])
    return name in out.splitlines()


def inspect(name):
    return json.loads(run(["docker", "inspect", name]))[0]


def host_path_for(info, dest):
    """Chemin hôte d'un mount par sa destination dans le conteneur."""
    for m in info.get("Mounts", []):
        if m.get("Destination") == dest:
            return m.get("Source")
    return None


def inject_metrics_block(traefik_yml_path, dry_run):
    """Ajoute entryPoints.metrics + metrics.prometheus dans traefik.yml."""
    with open(traefik_yml_path) as f:
        cfg = yaml.safe_load(f) or {}
    cfg.setdefault("entryPoints", {})["metrics"] = {"address": f":{METRICS_INTERNAL_PORT}"}
    cfg["metrics"] = {
        "prometheus": {
            "entryPoint": "metrics",
            "addEntryPointsLabels": True,
            "addRoutersLabels": True,
            "addServicesLabels": True,
        }
    }
    if dry_run:
        print(f"    [dry-run] écrirait le bloc metrics dans {traefik_yml_path}")
        return
    with open(traefik_yml_path, "w") as f:
        yaml.safe_dump(cfg, f, sort_keys=False, default_flow_style=False)
    print(f"    traefik.yml mis à jour ({traefik_yml_path})")


def recreate_pinned(info, metrics_port, dry_run):
    """Recrée le conteneur en préservant son image/binds/network + port metrics."""
    name = info["Name"].lstrip("/")
    image = info["Config"]["Image"]            # ÉPINGLE l'image courante (ex: traefik:v3.2)
    binds = info["HostConfig"].get("Binds", [])
    env = info["Config"].get("Env", [])
    restart = info["HostConfig"].get("RestartPolicy", {}).get("Name", "unless-stopped")
    # Toutes les networks attachées (primaire + secondaires)
    networks = list((info.get("NetworkSettings", {}).get("Networks") or {}).keys())
    primary = networks[0] if networks else info["HostConfig"].get("NetworkMode", "bridge")

    # Reconstruit les bindings de ports existants (protocole + IP hôte préservés)
    pub = []
    for cport, binds_list in (info["HostConfig"].get("PortBindings") or {}).items():
        # cport ex: "443/tcp" ou "53/udp"
        port_num, _, proto = cport.partition("/")
        proto = proto or "tcp"
        for b in binds_list:
            hp = b.get("HostPort")
            if not hp:
                continue
            host_ip = b.get("HostIp") or ""
            spec = f"{host_ip}:{hp}:{port_num}/{proto}" if host_ip else f"{hp}:{port_num}/{proto}"
            pub += ["-p", spec]
    pub += ["-p", f"{metrics_port}:{METRICS_INTERNAL_PORT}/tcp"]

    cmd = ["docker", "run", "-d", "--name", name, "--restart", restart,
           "--network", primary]
    for b in binds:
        cmd += ["-v", b]
    for e in env:
        cmd += ["-e", e]
    cmd += pub + [image]

    extra_networks = networks[1:]
    if dry_run:
        print(f"    [dry-run] docker rm -f {name} && {' '.join(cmd)}")
        for n in extra_networks:
            print(f"    [dry-run] docker network connect {n} {name}")
        return
    run(["docker", "rm", "-f", name], capture=False)
    run(cmd)
    for n in extra_networks:
        run(["docker", "network", "connect", n, name])
    print(f"    conteneur recréé (image épinglée: {image}, metrics :{metrics_port}, "
          f"networks: {', '.join(networks) or primary})")


def cmd_list(_args):
    print(f"{'NAME':<28}{'CONTAINER':<30}{'METRICS_PORT':<14}{'CONTAINER_IMAGE'}")
    for i in list_instances():
        img = "—"
        if container_exists(i["containerName"]):
            img = inspect(i["containerName"])["Config"]["Image"]
        port = i["metricsPort"] or "—"
        print(f"{i['name']:<28}{i['containerName']:<30}{str(port):<14}{img}")


def cmd_prometheus(args):
    """Génère le bloc de scrape Prometheus prêt à coller (cibles IP:port)."""
    rows = [i for i in list_instances() if i["metricsPort"]]
    if not rows:
        print("# Aucune instance avec metricsPort — lance d'abord `apply`.")
        return
    print('  - job_name: "traefik"')
    print("    metrics_path: /metrics")
    print("    scrape_interval: 15s")
    print("    static_configs:")
    for i in rows:
        print(f'      - targets: ["{args.host}:{i["metricsPort"]}"]')
        print(f'        labels: {{ project: "centraldispatch", '
              f'instance: "{i["containerName"]}", env: "{args.env}" }}')


def cmd_apply(args):
    targets = [t.strip() for t in args.only.split(",")] if args.only else None
    taken = used_ports()
    next_port = args.base

    for i in list_instances():
        if targets and i["name"] not in targets and i["containerName"] not in targets:
            continue
        if i["metricsPort"] and not args.force:
            print(f"• {i['name']}: déjà metricsPort={i['metricsPort']} (skip, --force pour réappliquer)")
            continue
        if not container_exists(i["containerName"]):
            print(f"• {i['name']}: conteneur {i['containerName']} introuvable (skip)")
            continue

        # Choisit un port libre
        port = i["metricsPort"] if (i["metricsPort"] and args.force) else None
        if port is None:
            while next_port in taken:
                next_port += 1
            port = next_port
            taken.add(port)
            next_port += 1

        print(f"• {i['name']} → metricsPort={port}")
        if not args.dry_run:
            psql(f'UPDATE "TraefikInstance" SET "metricsPort"={port} WHERE id=\'{i["id"]}\';')

        info = inspect(i["containerName"])
        tpath = host_path_for(info, "/etc/traefik/traefik.yml")
        if not tpath:
            print(f"    ⚠ traefik.yml introuvable dans les mounts — skip")
            continue
        inject_metrics_block(tpath, args.dry_run)
        recreate_pinned(info, port, args.dry_run)

    print("\nTerminé." + ("  (dry-run, aucune modif)" if args.dry_run else ""))
    if not args.dry_run:
        print("Pense à décommenter le job 'traefik' dans monitoring/prometheus/prometheus.yml")
        print("avec les cibles IP_hôte:metricsPort, puis recharger Prometheus.")


def main():
    p = argparse.ArgumentParser(description="Active les métriques Traefik par instance.")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list", help="Lister les instances et leur metricsPort").set_defaults(func=cmd_list)
    a = sub.add_parser("apply", help="Assigner metricsPort + recréer les conteneurs")
    a.add_argument("--base", type=int, default=23100, help="Premier port hôte (def: 23100)")
    a.add_argument("--only", default="", help="Limiter à certaines instances (noms séparés par des virgules)")
    a.add_argument("--force", action="store_true", help="Réappliquer même si metricsPort déjà défini")
    a.add_argument("--dry-run", action="store_true", help="Simuler sans rien modifier")
    a.set_defaults(func=cmd_apply)
    pr = sub.add_parser("prometheus", help="Générer le bloc de scrape Prometheus (cibles IP:port)")
    pr.add_argument("--host", required=True, help="IP hôte joignable par Prometheus (ex: 10.0.20.10)")
    pr.add_argument("--env", default="prod", help="Label env (def: prod)")
    pr.set_defaults(func=cmd_prometheus)
    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
