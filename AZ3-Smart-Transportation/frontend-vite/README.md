# AZ3 Smart Transportation Frontend

A modern React application built with Vite, featuring a clean architecture and optimized performance.

## 🚀 Features

- **Modern React 19** with latest features
- **Vite** for lightning-fast development and builds
- **TypeScript** support for type safety
- **Tailwind CSS** for utility-first styling
- **Ant Design** for UI components
- **React Router** for client-side routing
- **Axios** for HTTP requests
- **Socket.io** for real-time communication
- **Mapbox GL** for interactive maps
- **Lazy loading** for optimal performance

## 📦 Dependencies

### Core Dependencies

- React 19.1.1
- React DOM 19.1.1
- React Router DOM 7.9.4
- Ant Design 5.27.5
- Axios 1.12.2
- Socket.io Client 4.8.1

### Development Dependencies

- Vite 7.1.10
- TypeScript 5.8.3
- Tailwind CSS 4.1.14
- ESLint 9.36.0

## 🛠️ Getting Started

### Prerequisites

- Node.js 18+ (recommended: v22.20.0)
- npm 10+ (recommended: 10.9.3)

### Installation

1. Install dependencies:

```bash
npm install
```

2. Create environment file:

```bash
cp .env.example .env.local
```

3. Update environment variables in `.env.local`:

```env
VITE_PUBLIC_URL=http://localhost:4000
VITE_MAPBOX_TOKEN=your_mapbox_token_here
VITE_APP_NAME=AZ3 Smart Transportation
VITE_APP_VERSION=2.0.0
```

### Development

Start the development server:

```bash
npm run dev
```

The application will be available at `http://localhost:3000`

### Building

Build for production:

```bash
npm run build
```

Build for local environment:

```bash
npm run build:local
```

Preview production build:

```bash
npm run preview
```

## 📁 Project Structure

```
src/
├── components/          # Reusable UI components
│   ├── Sidebar/        # Navigation sidebar
│   └── LoadingSpinner/ # Loading component
├── pages/              # Page components
│   ├── Login/          # Authentication page
│   ├── DatabaseControl/
│   └── ...
├── utils/              # Utility functions
│   └── axios.js        # HTTP client configuration
├── constants/          # Application constants
│   └── sidebar-menu.js # Navigation menu structure
├── assets/             # Static assets
│   ├── icons/          # Icon files
│   └── images/         # Image files
├── App.jsx             # Main application component
├── main.jsx            # Application entry point
└── index.css           # Global styles
```

## 🎨 Styling

The application uses a combination of:

- **Tailwind CSS** for utility-first styling
- **Ant Design** for UI components
- **Custom CSS** for specific overrides

## 🔧 Configuration

### Vite Configuration

- Path aliases for clean imports
- Proxy configuration for API calls
- Code splitting for optimal bundle size
- Environment variable support

### TypeScript Configuration

- Strict type checking
- Path mapping for clean imports
- Modern ES2020 target

## 🚀 Performance Optimizations

- **Code splitting** with React.lazy()
- **Bundle optimization** with manual chunks
- **Tree shaking** for unused code elimination
- **Lazy loading** for route-based components
- **Optimized assets** and images

## 🔒 Security

- Environment variable validation
- Secure HTTP client configuration
- Authentication token handling
- CORS configuration

## 📱 Responsive Design

The application is fully responsive and works on:

- Desktop (1200px+)
- Tablet (768px - 1199px)
- Mobile (320px - 767px)

## 🧪 Development Tools

- **ESLint** for code linting
- **TypeScript** for type checking
- **Vite** for fast development
- **Hot Module Replacement** for instant updates

## 📝 Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint
- `npm run lint:fix` - Fix ESLint issues
- `npm run type-check` - Run TypeScript type checking

## 🔄 Migration from CRA

This project was migrated from Create React App to Vite for:

- **Faster development** with instant HMR
- **Smaller bundle size** with better tree shaking
- **Modern tooling** with latest features
- **Better performance** with optimized builds

## 🤝 Contributing

1. Follow the existing code style
2. Use TypeScript for new components
3. Write meaningful commit messages
4. Test your changes thoroughly
5. Update documentation as needed

## 📄 License

This project is proprietary software for AZ3 Smart Transportation.