export default function ServicesSection() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Services</h2>
        <p className="text-gray-400">
          Representation des applications backend avec monitoring de sante.
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Health Check Methods</h3>
        <div className="space-y-2">
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-300 rounded text-sm font-mono">TCP</span>
            <span className="text-gray-400 text-sm">Verifie si le port est ouvert (le plus leger)</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded text-sm font-mono">HEAD</span>
            <span className="text-gray-400 text-sm">Requete HTTP HEAD (pas de body)</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-purple-500/20 text-purple-300 rounded text-sm font-mono">GET</span>
            <span className="text-gray-400 text-sm">Requete HTTP GET complete</span>
          </div>
          <div className="flex items-center gap-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <span className="px-2 py-0.5 bg-gray-500/20 text-gray-300 rounded text-sm font-mono">NONE</span>
            <span className="text-gray-400 text-sm">Desactive</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-white mb-3">Statuts</h3>
        <div className="flex flex-wrap gap-2">
          <span className="px-3 py-1 bg-green-500/20 text-green-300 rounded-full text-sm">ONLINE</span>
          <span className="px-3 py-1 bg-red-500/20 text-red-300 rounded-full text-sm">OFFLINE</span>
          <span className="px-3 py-1 bg-gray-500/20 text-gray-300 rounded-full text-sm">UNKNOWN</span>
          <span className="px-3 py-1 bg-amber-500/20 text-amber-300 rounded-full text-sm">MAINTENANCE</span>
        </div>
      </div>
    </div>
  );
}
