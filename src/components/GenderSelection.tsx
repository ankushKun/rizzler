interface GenderSelectionProps {
  onGenderSelected: (gender: 'M' | 'F') => void
}

const GenderSelection: React.FC<GenderSelectionProps> = ({ onGenderSelected }) => {
  return (
    <div className="gender-selection">
      <div className="gender-selection-container">
        <h1>Select Your Gender</h1>
        <p>This helps us find your perfect match!</p>
        
        <div className="gender-buttons">
          <button 
            className="gender-button male"
            onClick={() => onGenderSelected('M')}
          >
            <div className="gender-icon">👨</div>
            <span>Male</span>
          </button>
          
          <button 
            className="gender-button female"
            onClick={() => onGenderSelected('F')}
          >
            <div className="gender-icon">👩</div>
            <span>Female</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default GenderSelection
