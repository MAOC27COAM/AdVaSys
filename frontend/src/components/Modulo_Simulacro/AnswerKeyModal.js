import React, { useState, useEffect } from 'react';
import styles from './SimulationInstanceUpload.module.css';

const AnswerKeyModal = ({ totalQuestions, initialAnswerKey, onSave, onClose }) => {
  const [answers, setAnswers] = useState(initialAnswerKey);

  useEffect(() => {
    setAnswers(initialAnswerKey);
  }, [initialAnswerKey]);

  const handleAnswerChange = (qNum, value) => {
    setAnswers((prev) => ({ ...prev, [qNum]: value.toUpperCase() }));
  };

  const saveAndClose = () => {
    onSave(answers);
  };

  const options = ['A', 'B', 'C', 'D', 'E'];

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
        <h4>Definir Clave de Respuestas</h4>
        <p>Selecciona la alternativa correcta para cada una de las {totalQuestions} preguntas.</p>
        <div className={styles.answerKeyGrid}>
          {Array.from({ length: totalQuestions }, (_, i) => i + 1).map((qNum) => (
            <div key={qNum} className={styles.questionInput}>
              <label htmlFor={`q-key-${qNum}`}>{qNum}.</label>
              <select
                id={`q-key-${qNum}`}
                value={answers[qNum] || ''}
                onChange={(e) => handleAnswerChange(qNum, e.target.value)}
              >
                <option value="">-</option>
                {options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
        <div className={styles.modalActions}>
          <button type="button" onClick={onClose} className={styles.secondaryButton}>
            Cancelar
          </button>
          <button type="button" onClick={saveAndClose} className={styles.primaryButton}>
            Guardar Clave
          </button>
        </div>
      </div>
    </div>
  );
};

export default AnswerKeyModal;
