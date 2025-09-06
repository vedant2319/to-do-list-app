import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { clerkMiddleware, requireAuth, getAuth, clerkClient } from '@clerk/express';

import Todo from './models/Todo.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware - ORDER IS CRITICAL
app.use(cors({
    origin: process.env.NODE_ENV === 'production' ? 'your-production-url' : 'http://localhost:3000',
    credentials: true
}));

app.use(express.json());

// Clerk middleware - must be applied before routes
app.use(clerkMiddleware());

// MongoDB Connection
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/todoapp', {
    useNewUrlParser: true,
    useUnifiedTopology: true
})
.then(() => console.log('Connected to MongoDB'))
.catch(err => console.error('MongoDB connection error:', err));

// Authentication helper middleware
const attachUserId = (req, res, next) => {
    const auth = getAuth(req);
    if (!auth.userId) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    req.userId = auth.userId;
    next();
};

// API ROUTES FIRST - Before static files
// GET - Authentication status
app.get('/api/auth-status', (req, res) => {
    try {
        const auth = getAuth(req);
        res.json({
            isAuthenticated: !!auth.userId,
            userId: auth.userId || null
        });
    } catch (error) {
        console.error('Auth status error:', error);
        res.status(500).json({ error: 'Failed to check auth status' });
    }
});

// GET - User profile endpoint
app.get('/api/user', requireAuth(), async (req, res) => {
    try {
        const auth = getAuth(req);
        const user = await clerkClient.users.getUser(auth.userId);

        res.json({
            id: user.id,
            firstName: user.firstName,
            lastName: user.lastName,
            emailAddress: user.emailAddresses?.[0]?.emailAddress,
            imageUrl: user.imageUrl
        });
    } catch (error) {
        console.error('Error loading user:', error);
        res.status(500).json({ error: 'Failed to load user profile' });
    }
});

// GET - Read all todos for the authenticated user
app.get('/api/todos', requireAuth(), attachUserId, async (req, res) => {
    try {
        const todos = await Todo.find({ userId: req.userId }).sort({ createdAt: -1 });
        res.json(todos);
    } catch (error) {
        console.error('Error loading todos:', error);
        res.status(500).json({ error: error.message });
    }
});

// GET - Read single todo by ID for the authenticated user
app.get('/api/todos/:id', requireAuth(), attachUserId, async (req, res) => {
    try {
        const todo = await Todo.findOne({ _id: req.params.id, userId: req.userId });
        if (!todo) {
            return res.status(404).json({ error: 'Todo not found' });
        }
        res.json(todo);
    } catch (error) {
        console.error('Error loading todo:', error);
        res.status(500).json({ error: error.message });
    }
});

// POST - Create new todo for the authenticated user
app.post('/api/todos', requireAuth(), attachUserId, async (req, res) => {
    try {
        const { title, description, priority } = req.body;

        if (!title) {
            return res.status(400).json({ error: 'Title is required' });
        }

        const newTodo = new Todo({
            title,
            description,
            priority,
            userId: req.userId
        });

        const savedTodo = await newTodo.save();
        res.status(201).json(savedTodo);
    } catch (error) {
        console.error('Error creating todo:', error);
        res.status(400).json({ error: error.message });
    }
});

// PUT - Update todo for the authenticated user
app.put('/api/todos/:id', requireAuth(), attachUserId, async (req, res) => {
    try {
        const { title, description, completed, priority } = req.body;

        const updatedTodo = await Todo.findOneAndUpdate(
            { _id: req.params.id, userId: req.userId },
            { title, description, completed, priority, updatedAt: Date.now() },
            { new: true, runValidators: true }
        );

        if (!updatedTodo) {
            return res.status(404).json({ error: 'Todo not found' });
        }

        res.json(updatedTodo);
    } catch (error) {
        console.error('Error updating todo:', error);
        res.status(400).json({ error: error.message });
    }
});

// DELETE - Delete todo for the authenticated user
app.delete('/api/todos/:id', requireAuth(), attachUserId, async (req, res) => {
    try {
        const deletedTodo = await Todo.findOneAndDelete({
            _id: req.params.id,
            userId: req.userId
        });

        if (!deletedTodo) {
            return res.status(404).json({ error: 'Todo not found' });
        }

        res.json({ message: 'Todo deleted successfully', todo: deletedTodo });
    } catch (error) {
        console.error('Error deleting todo:', error);
        res.status(500).json({ error: error.message });
    }
});

// STATIC FILES MIDDLEWARE - After API routes
app.use(express.static(path.join(__dirname, 'public')));

// AUTHENTICATION ROUTES - After static middleware
app.get('/sign-in', (req, res) => {
    console.log('Serving sign-in page');
    const filePath = path.join(__dirname, 'public', 'auth.html');
    console.log('Auth file path:', filePath);
    
    res.sendFile(filePath, (err) => {
        if (err) {
            console.error('Error serving auth.html:', err);
            res.status(404).send(`
                <html>
                    <body>
                        <h1>Authentication page not found</h1>
                        <p>Please ensure auth.html exists in the public folder.</p>
                        <a href="/">← Back to home</a>
                    </body>
                </html>
            `);
        }
    });
});

app.get('/sign-up', (req, res) => {
    console.log('Serving sign-up page');
    const filePath = path.join(__dirname, 'public', 'auth.html');
    
    res.sendFile(filePath, (err) => {
        if (err) {
            console.error('Error serving auth.html:', err);
            res.status(404).send(`
                <html>
                    <body>
                        <h1>Authentication page not found</h1>
                        <p>Please ensure auth.html exists in the public folder.</p>
                        <a href="/">← Back to home</a>
                    </body>
                </html>
            `);
        }
    });
});

// Serve the main page
app.get('/', (req, res) => {
    console.log('Serving main page');
    const filePath = path.join(__dirname, 'public', 'index.html');
    
    res.sendFile(filePath, (err) => {
        if (err) {
            console.error('Error serving index.html:', err);
            res.status(404).send(`
                <html>
                    <body>
                        <h1>Main page not found</h1>
                        <p>Please ensure index.html exists in the public folder.</p>
                    </body>
                </html>
            `);
        }
    });
});

// 404 handler for unmatched routes
app.use((req, res) => {
    console.log('404 - Route not found:', req.method, req.url);
    res.status(404).json({ error: `Route ${req.method} ${req.url} not found` });
});

// Global Error handling middleware
app.use((error, req, res, next) => {
    console.error('Global error:', error);
    
    if (error.code === 'UNAUTHENTICATED') {
        return res.status(401).json({ error: 'Authentication required' });
    }
    
    if (error.name === 'ValidationError') {
        return res.status(400).json({ error: error.message });
    }
    
    if (error.code === 11000) {
        return res.status(400).json({ error: 'Duplicate entry' });
    }
    
    res.status(500).json({ error: 'Internal server error', details: error.message });
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Public directory: ${path.join(__dirname, 'public')}`);
    console.log('Make sure these files exist:');
    console.log('- public/index.html');
    console.log('- public/auth.html');
    console.log('- public/style.css');
    console.log('- public/script.js');
});
