import { Alert, CodeBlock } from './DocHelpers';

export default function LoadBalancerSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Load Balancer</h2>
        <p className="text-gray-400">
          Repartition de charge entre plusieurs serveurs backend pour haute disponibilite et performance.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Strategies de repartition</h3>
        <div className="space-y-3">
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">Round Robin</div>
            <p className="text-sm text-gray-400">
              Distribution equitable entre tous les backends. Chaque requete va au serveur suivant.
            </p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">Weighted</div>
            <p className="text-sm text-gray-400">
              Distribution basee sur le poids de chaque backend. Un serveur avec weight=2 recoit 2x plus de trafic.
            </p>
          </div>
          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
            <div className="font-medium text-white mb-1">Failover</div>
            <p className="text-sm text-gray-400">
              Utilise le premier backend disponible. Bascule sur le suivant uniquement si le premier est down.
            </p>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Configuration</h3>
        <CodeBlock title="Exemple de service avec Load Balancer">
{`Service: my-api
├── Load Balancer: Enabled
├── Strategy: Round Robin
├── Sticky Sessions: Enabled (cookie: lb_session)
├── Health Check: /health (interval: 10s)
│
└── Backends:
    ├── http://server1:3000 (weight: 1)
    ├── http://server2:3000 (weight: 1)
    └── http://server3:3000 (weight: 2)`}
        </CodeBlock>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Sticky Sessions</h3>
        <p className="text-gray-400 mb-3">
          Permet de maintenir un utilisateur sur le meme backend pendant toute sa session.
          Utile pour les applications avec etat cote serveur.
        </p>
        <Alert type="info">
          Un cookie est utilise pour identifier le backend assigne. Le nom du cookie est configurable.
        </Alert>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Health Checks</h3>
        <p className="text-gray-400">
          Traefik verifie regulierement la sante des backends et retire automatiquement
          ceux qui ne repondent pas.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Intervalle</div>
            <div className="text-xs text-gray-500">Frequence des checks (ex: 10s, 30s)</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Timeout</div>
            <div className="text-xs text-gray-500">Delai max de reponse (ex: 3s)</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Path</div>
            <div className="text-xs text-gray-500">Endpoint a verifier (ex: /health)</div>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
            <div className="text-sm font-medium text-gray-300">Pass Host Header</div>
            <div className="text-xs text-gray-500">Transmet le header Host original</div>
          </div>
        </div>
      </div>
    </div>
  );
}
