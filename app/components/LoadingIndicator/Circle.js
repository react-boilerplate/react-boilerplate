import PropTypes from 'prop-types';
import styled, { css, keyframes } from 'styled-components';

const circleFadeDelay = keyframes`
  0%,
  39%,
  100% {
    opacity: 0;
  }

  40% {
    opacity: 1;
  }
`;

// Transient props ($rotate, $delay) style the element without reaching the DOM
const CirclePrimitive = styled.div`
  width: 100%;
  height: 100%;
  position: absolute;
  left: 0;
  top: 0;
  ${({ $rotate }) =>
    $rotate &&
    css`
      transform: rotate(${$rotate}deg);
    `}

  &::before {
    content: '';
    display: block;
    margin: 0 auto;
    width: 15%;
    height: 15%;
    background-color: #999;
    border-radius: 100%;
    animation: ${circleFadeDelay} 1.2s infinite ease-in-out both;
    ${({ $delay }) =>
      $delay &&
      css`
        animation-delay: ${$delay}s;
      `}
  }
`;

const Circle = ({ rotate, delay }) => (
  <CirclePrimitive $rotate={rotate} $delay={delay} />
);

Circle.propTypes = {
  delay: PropTypes.number,
  rotate: PropTypes.number,
};

export default Circle;
