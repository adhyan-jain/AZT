'use client';

import { useState } from 'react';
import { mockArticles } from '@/lib/mock-data';

export default function AdminArticlesPage() {
  const [articles, setArticles] = useState(mockArticles);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingScore, setEditingScore] = useState<number>(0);

  const handleScoreChange = (id: string, newScore: number) => {
    setArticles(
      articles.map((article) =>
        article.id === id ? { ...article, score: newScore } : article
      )
    );
  };

  const startEditing = (id: string, currentScore: number) => {
    setEditingId(id);
    setEditingScore(currentScore);
  };

  const saveScore = (id: string) => {
    handleScoreChange(id, editingScore);
    setEditingId(null);
  };

  const sortedArticles = [...articles].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <h1 className="text-4xl font-bold text-newspaper-red mb-2">
        एडमिन — समाचार प्रबंधन
      </h1>
      <p className="text-muted mb-8">
        समाचार के स्कोर को संपादित करें। उच्च स्कोर वाले समाचार पहले दिखाई देंगे।
      </p>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-border">
          <thead>
            <tr className="bg-charcoal text-white">
              <th className="border border-border px-4 py-2 text-left">शीर्षक</th>
              <th className="border border-border px-4 py-2 text-left">संस्करण</th>
              <th className="border border-border px-4 py-2 text-center">प्रकाशित</th>
              <th className="border border-border px-4 py-2 text-center">स्कोर</th>
              <th className="border border-border px-4 py-2 text-center">क्रिया</th>
            </tr>
          </thead>
          <tbody>
            {sortedArticles.map((article) => (
              <tr key={article.id} className="hover:bg-cream-dark transition-colors">
                <td className="border border-border px-4 py-3">
                  <div className="font-medium text-charcoal">{article.title}</div>
                  <div className="text-xs text-muted mt-1">
                    {new Date(article.createdAt).toLocaleDateString('hi-IN')}
                  </div>
                </td>
                <td className="border border-border px-4 py-3 text-sm">
                  {article.edition?.title}
                </td>
                <td className="border border-border px-4 py-3 text-center">
                  {article.isPublished ? (
                    <span className="text-green-600 font-medium">✓</span>
                  ) : (
                    <span className="text-red-600 font-medium">✗</span>
                  )}
                </td>
                <td className="border border-border px-4 py-3">
                  {editingId === article.id ? (
                    <div className="flex gap-2 justify-center">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={editingScore}
                        onChange={(e) => setEditingScore(Number(e.target.value))}
                        className="w-16 px-2 py-1 border border-border rounded text-center"
                      />
                      <button
                        onClick={() => saveScore(article.id)}
                        className="px-3 py-1 bg-green-600 text-white text-xs rounded hover:bg-green-700"
                      >
                        सेव
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1 bg-gray-400 text-white text-xs rounded hover:bg-gray-500"
                      >
                        रद्द करें
                      </button>
                    </div>
                  ) : (
                    <div className="text-center">
                      <span className="font-bold text-newspaper-red text-lg">
                        {article.score}
                      </span>
                    </div>
                  )}
                </td>
                <td className="border border-border px-4 py-3 text-center">
                  {editingId !== article.id && (
                    <button
                      onClick={() => startEditing(article.id, article.score)}
                      className="px-3 py-1 bg-newspaper-red text-white text-xs rounded hover:bg-red-700"
                    >
                      संपादित करें
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-8 p-4 bg-cream border border-border rounded">
        <h3 className="font-bold text-charcoal mb-2">नोट:</h3>
        <p className="text-sm text-muted">
          • स्कोर 0 से 100 के बीच हो सकता है<br/>
          • उच्च स्कोर वाले समाचार समाचार पृष्ठ पर पहले दिखाई देंगे<br/>
          • यह परिवर्तन अभी लोकल है। स्थायी परिवर्तन के लिए डेटाबेस एकीकरण की आवश्यकता है।
        </p>
      </div>
    </div>
  );
}
    </div>
  );
}
