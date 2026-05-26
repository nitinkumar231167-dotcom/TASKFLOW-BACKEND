const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

mongoose.connect(process.env.MONGODB_URI || 'mongodb+srv://nitin:nitin1234@cluster0.j59d6td.mongodb.net/taskflow?appName=Cluster0');

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true, minlength: 3, maxlength: 100 },
  description: { type: String, maxlength: 500 },
  importance: { type: Number, required: true, min: 1, max: 5 },
  dueDate: { type: Date, required: true },
  status: { type: String, enum: ['pending', 'completed'], default: 'pending' },
  createdAt: { type: Date, default: Date.now }
});

const Task = mongoose.model('Task', taskSchema);

function calcScore(task) {
  if (task.status === 'completed') return 0;
  const days = Math.max(Math.floor((new Date(task.dueDate) - new Date()) / 86400000), 1);
  return Math.round(((task.importance * 10) + (100 / days)) * 100) / 100;
}

app.post('/bfhl/tasks', async (req, res) => {
  try {
    const { title, description, importance, dueDate } = req.body;
    if (!title || !importance || !dueDate) return res.status(400).json({ error: 'Missing required fields' });
    if (importance < 1 || importance > 5) return res.status(400).json({ error: 'Importance must be 1-5' });
    if (new Date(dueDate) <= new Date()) return res.status(400).json({ error: 'dueDate must be future' });
    const task = await Task.create({ title, description, importance, dueDate });
    res.status(201).json({ ...task.toObject(), priorityScore: calcScore(task) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/bfhl/tasks/stats', async (req, res) => {
  try {
    const stats = await Task.aggregate([
      { $facet: {
        total: [{ $count: 'count' }],
        pending: [{ $match: { status: 'pending' } }, { $count: 'count' }],
        completed: [{ $match: { status: 'completed' } }, { $count: 'count' }],
        overdue: [{ $match: { status: 'pending', dueDate: { $lt: new Date() } } }, { $count: 'count' }],
        byImportance: [{ $group: { _id: '$importance', count: { $sum: 1 } } }],
        avgImportance: [{ $group: { _id: null, avg: { $avg: '$importance' } } }]
      }}
    ]);
    const s = stats[0];
    res.json({
      totalTasks: s.total[0]?.count || 0,
      pendingTasks: s.pending[0]?.count || 0,
      completedTasks: s.completed[0]?.count || 0,
      overdueTasks: s.overdue[0]?.count || 0,
      averageImportance: Math.round((s.avgImportance[0]?.avg || 0) * 100) / 100,
      tasksByImportance: Object.fromEntries(s.byImportance.map(x => [x._id, x.count]))
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/bfhl/tasks', async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.minImportance) filter.importance = { $gte: parseInt(req.query.minImportance) };
    const tasks = await Task.find(filter);
    const result = tasks.map(t => ({ ...t.toObject(), priorityScore: calcScore(t) }))
      .sort((a, b) => b.priorityScore - a.priorityScore);
    res.json(result);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch('/bfhl/tasks/:id', async (req, res) => {
  try {
    const task = await Task.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ ...task.toObject(), priorityScore: calcScore(task) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.delete('/bfhl/tasks/:id', async (req, res) => {
  try {
    const task = await Task.findByIdAndDelete(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ message: 'Deleted' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.listen(3000, () => console.log('Server running on port 3000'));