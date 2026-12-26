import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GraduationCap, Lock, User, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import styles from './Login.module.css';

function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const navigate = useNavigate();
  const { login, isLoading, authError, clearAuthError } = useAuth();

  useEffect(() => {
    if (authError) {
      setError(authError);
    }
  }, [authError]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    clearAuthError();
    try {
      await login(username, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Credenciales incorrectas o error al iniciar sesión.');
    }
  };

  const bgImageUrl = `${process.env.PUBLIC_URL || ''}/img_fondo_login.png`;

  return (
    <div
      className={styles.loginPage}
      style={{ backgroundImage: `url('${bgImageUrl}')` }}
    >
      <div className={styles.wrapper}>
        <div className={styles.formBox}>
          <div className={styles.brandHeader}>
            <div className={styles.brandIcon}>
              <img
                  src="/favicon21.ico"
                  alt="Logo"
                  width={100}
                  height={100}
                />
            </div>
            <h1 className={styles.brandTitle}>Aduni Vallejo</h1>
            <p className={styles.brandSubtitle}>Intranet Académica Institucional</p>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            {error && (
              <div className={styles.errorMessage} role="alert">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            <div className={styles.fieldGroup}>
              <label htmlFor="username" className={styles.fieldLabel}>
                Usuario o DNI
              </label>
              <div className={styles.inputWrapper}>
                <User size={18} className={styles.inputIcon} />
                <input
                  type="text"
                  id="username"
                  placeholder="Ingresa tu usuario"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="password" className={styles.fieldLabel}>
                Contraseña
              </label>
              <div className={styles.inputWrapper}>
                <Lock size={18} className={styles.inputIcon} />
                <input
                  type="password"
                  id="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className={`${styles.btn} ${isLoading ? styles.loading : ''}`}
              disabled={isLoading}
            >
              {isLoading ? 'Iniciando sesión...' : 'Ingresar a la Intranet'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default Login;
